"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { voidPayment, waiveLateFee } from "./corrections";

export type CorrectionState = {
  error?: string;
  max?: string; // the most that can be waived, with a waiver error
  voided?: string; // receipt number
  waived?: { title: string; amount: string };
  values?: Record<string, string>;
  at?: number;
};

/** Void one receipt (bound on the receipt page). Field: reason. */
export async function voidPaymentAction(paymentId: number, _prev: CorrectionState, formData: FormData): Promise<CorrectionState> {
  const user = await assertPermission("payment.void");
  const { school, sdb } = await getSchoolDb();
  const values = { reason: String(formData.get("reason") ?? "") };
  const r = await voidPayment(sdb, school.id, paymentId, values.reason, user.id);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(`/admin/fees/payments/${paymentId}`);
  revalidatePath("/admin/fees/payments");
  revalidatePath("/admin/fees/collect");
  return { voided: r.receiptNo, at: Date.now() };
}

/** Waive late fee on one invoice. Fields: invoiceId, amount (empty = all), reason. */
export async function waiveLateFeeAction(_prev: CorrectionState, formData: FormData): Promise<CorrectionState> {
  const user = await assertPermission("lateFee.waive");
  const { school, sdb } = await getSchoolDb();
  const values = { invoiceId: String(formData.get("invoiceId") ?? ""), amount: String(formData.get("amount") ?? ""), reason: String(formData.get("reason") ?? "") };
  const r = await waiveLateFee(sdb, school.id, Number(values.invoiceId), values.amount, values.reason, user.id);
  if (!r.ok) return { error: r.error, max: r.max, values, at: Date.now() };
  revalidatePath("/admin/fees/collect");
  return { waived: { title: r.invoiceTitle, amount: r.waived }, at: Date.now() };
}
