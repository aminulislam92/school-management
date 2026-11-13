"use server";

import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { receiptSms, tryAutoSms, type AutoSms } from "@/server/sms/auto";
import { collectPayment } from "./payments";

export type CollectFormValues = { invoiceIds: number[]; advance: string[]; amount: string; method: string; trxId: string; paidOn: string };
export type CollectState = {
  error?: string;
  due?: string;
  values?: CollectFormValues;
  receipt?: { paymentId: number; receiptNo: string; amount: string; months: number };
  /** The receipt SMS to the guardian. */
  sms?: AutoSms;
  at?: number;
};

/** Take a payment for one enrollment (bound on the page). Fields: invoice (many), advance (many "feeTypeId:YYYY-MM"), amount, method, trxId, paidOn. */
export async function collectPaymentAction(enrollmentId: number, _prev: CollectState, formData: FormData): Promise<CollectState> {
  const user = await assertPermission("fee.collect");
  const { school, sdb } = await getSchoolDb();
  const values: CollectFormValues = {
    invoiceIds: formData.getAll("invoice").map(Number).filter((n) => Number.isInteger(n) && n > 0),
    advance: formData.getAll("advance").map(String).filter((k) => /^\d{1,9}:\d{4}-\d{2}$/.test(k)).slice(0, 24),
    amount: String(formData.get("amount") ?? ""),
    method: String(formData.get("method") ?? ""),
    trxId: String(formData.get("trxId") ?? ""),
    paidOn: String(formData.get("paidOn") ?? ""),
  };
  const r = await collectPayment(sdb, school.id, { enrollmentId, ...values }, user.id, toDhakaYmd(new Date()));
  if (!r.ok) {
    if (r.error === "changed") revalidatePath("/admin/fees/collect"); // show what is owed now
    return { error: r.error, due: r.due, values, at: Date.now() };
  }
  const sms = await tryAutoSms(() => receiptSms(sdb, school, r.paymentId));
  revalidatePath("/admin/fees/collect");
  return { receipt: { paymentId: r.paymentId, receiptNo: r.receiptNo, amount: r.amount, months: r.allocations.length }, sms, at: Date.now() };
}
