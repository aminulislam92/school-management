"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseBulkForm } from "./bulk-schema";
import { previewBulk, sendBulk, type BulkPreview } from "./bulk";

export type BulkState = {
  errors?: Record<string, string>;
  values?: Record<string, string>;
  preview?: BulkPreview;
  /** the numbers changed between the preview and the send: look again */
  changed?: boolean;
  sent?: { queued: number; credits: number; balance: number };
  sendError?: { error: "credits" | "nothing" | "tooMany"; needed?: number; balance?: number };
  at?: number;
};

const KEYS = ["group", "classId", "sectionId", "body", "withLeft"];

/** One form, two buttons: intent=preview (count, cost, samples) and intent=send (with the preview's token and credits). */
export async function bulkSmsAction(_prev: BulkState, formData: FormData): Promise<BulkState> {
  const user = await assertPermission("sms.send");
  const { school, sdb } = await getSchoolDb();
  const values = Object.fromEntries(KEYS.map((k) => [k, String(formData.get(k) ?? "")]));
  const at = Date.now();
  const p = parseBulkForm(formData);
  if (!p.ok) return { errors: p.errors, values, at };

  if (formData.get("intent") === "send") {
    const token = String(formData.get("token") ?? "");
    const expect = Number(formData.get("expect"));
    if (!/^[A-Za-z0-9_-]{12}$/.test(token) || !Number.isInteger(expect)) return { errors: { form: "previewFirst" }, values, at };
    // the form was changed after the preview: show the new numbers first, send nothing
    if (String(formData.get("sig") ?? "") !== JSON.stringify(values)) return { preview: await previewBulk(sdb, school, p.data, token), changed: true, values, at };
    const r = await sendBulk(sdb, school, p.data, token, expect, user.id);
    if (r.ok) {
      revalidatePath("/admin/sms/send");
      return { sent: { queued: r.queued, credits: r.credits, balance: r.balance }, values, at };
    }
    if (r.error === "changed") return { preview: r.preview, changed: true, values, at };
    return { sendError: r.error === "credits" ? { error: "credits", needed: r.needed, balance: r.balance } : { error: r.error }, values, at };
  }
  const preview = await previewBulk(sdb, school, p.data, randomBytes(9).toString("base64url"));
  return { preview, values, at };
}
