"use server";

// SMS to a circular's applicants (T10.6): the admission office's work, and it spends the school's
// SMS credits — so both admission.manage and sms.send. Bound to the circular; the service reads
// it through sdb (another school's id finds nobody).
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { BulkState } from "@/server/sms/bulk-actions";
import { parseApplicantSmsForm } from "./applicant-sms-schema";
import { previewApplicantSms, sendApplicantSms } from "./applicant-sms";

const KEYS = ["group", "seatId", "body"];

/** One form, two buttons: intent=preview and intent=send (with the preview's token and credits). */
export async function applicantSmsAction(circularId: number, _prev: BulkState, formData: FormData): Promise<BulkState> {
  await assertPermission("admission.manage");
  const user = await assertPermission("sms.send");
  const { school, sdb } = await getSchoolDb();
  const values = Object.fromEntries(KEYS.map((k) => [k, String(formData.get(k) ?? "")]));
  const at = Date.now();
  const p = parseApplicantSmsForm(formData);
  if (!p.ok) return { errors: p.errors, values, at };
  if (!(await sdb.admissionCircular.findUnique({ where: { id: circularId }, select: { id: true } }))) return { errors: { form: "previewFirst" }, values, at };
  if (p.data.seatId && !(await sdb.admissionSeat.findFirst({ where: { id: p.data.seatId, circularId }, select: { id: true } }))) return { errors: { group: "group" }, values, at };

  if (formData.get("intent") === "send") {
    const token = String(formData.get("token") ?? "");
    const expect = Number(formData.get("expect"));
    if (!/^[A-Za-z0-9_-]{12}$/.test(token) || !Number.isInteger(expect)) return { errors: { form: "previewFirst" }, values, at };
    if (String(formData.get("sig") ?? "") !== JSON.stringify(values)) return { preview: await previewApplicantSms(sdb, school, circularId, p.data, token), changed: true, values, at };
    const r = await sendApplicantSms(sdb, school, circularId, p.data, token, expect, user.id);
    if (r.ok) {
      revalidatePath(`/admin/admission/${circularId}/sms`);
      return { sent: { queued: r.queued, credits: r.credits, balance: r.balance }, values, at };
    }
    if (r.error === "changed") return { preview: r.preview, changed: true, values, at };
    return { sendError: r.error === "credits" ? { error: "credits", needed: r.needed, balance: r.balance } : { error: r.error }, values, at };
  }
  return { preview: await previewApplicantSms(sdb, school, circularId, p.data, randomBytes(9).toString("base64url")), values, at };
}
