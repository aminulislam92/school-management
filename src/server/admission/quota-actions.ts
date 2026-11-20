"use server";

// Quotas (T10.5): the office (admission.manage). Bound to the circular or the application; the
// service reads them through sdb (another school's id finds nothing).
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseQuotaForm } from "./quota-schema";
import { saveQuotas, setQuota } from "./quotas";

export type QuotaState = { error?: string; errors?: Record<string, string>; values?: Record<string, string>; done?: boolean; at?: number };

const values = (f: FormData) => Object.fromEntries([...f.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

/** The circular's quotas: on_<KIND>, mode_<KIND>, value_<KIND>, twins. */
export async function saveQuotasAction(circularId: number, _prev: QuotaState, formData: FormData): Promise<QuotaState> {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  const p = parseQuotaForm(formData);
  if (!p.ok) return { errors: p.errors, values: values(formData), at: Date.now() };
  const r = await saveQuotas(sdb, school.id, circularId, p.data, user.id);
  if (!r.ok) return { error: r.error, values: values(formData), at: Date.now() };
  revalidatePath(`/admin/admission/${circularId}`, "layout");
  revalidatePath("/admission", "layout");
  return { done: true, at: Date.now() };
}

/** One application's claim as the office checked it: quota, twin, refused. */
export async function setQuotaAction(applicationId: number, _prev: QuotaState, formData: FormData): Promise<QuotaState> {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  const claim = { quota: String(formData.get("quota") ?? ""), twin: String(formData.get("twin") ?? ""), refused: formData.get("refused") === "on" };
  const r = await setQuota(sdb, school.id, applicationId, claim, user.id);
  if (!r.ok) return { error: r.error, values: values(formData), at: Date.now() };
  revalidatePath("/admin/admission", "layout");
  return { done: true, at: Date.now() };
}
