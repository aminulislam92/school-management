"use server";

// Staff library dues (T16.5): accounts marks one paid with the receipt number (fee.collect); an
// admin waives one with a reason (lateFee.waive). Logged.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { markDuePaid, waiveDue } from "./dues";

export type DueState = { error?: string; done?: "PAID" | "WAIVED"; at?: number };

export async function settleDueAction(id: number, _prev: DueState, formData: FormData): Promise<DueState> {
  const waive = formData.get("intent") === "waive";
  const user = await assertPermission(waive ? "lateFee.waive" : "fee.collect");
  const { school, sdb } = await getSchoolDb();
  const r = waive ? await waiveDue(sdb, school.id, user.id, id, String(formData.get("reason") ?? "")) : await markDuePaid(sdb, school.id, user.id, id, String(formData.get("receiptNo") ?? ""));
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/fees/library-dues");
  return { done: waive ? "WAIVED" : "PAID", at: Date.now() };
}
