// Where a guardian lands after a gateway sends them back from paying fees (both gateways' routes).
// A receipt made just now also sends its SMS — once: the redirect and SSLCommerz's notification
// can both arrive, only the one that made the receipt is `fresh`.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { receiptSms, tryAutoSms, type SmsSchool } from "@/server/sms/auto";
import type { FeeFinish } from "./online";

export async function feeLanding(sdb: SchoolDb, school: SmsSchool, r: FeeFinish | null, notPaid: string): Promise<string> {
  if (r?.fresh && r.paymentId) await tryAutoSms(() => receiptSms(sdb, school, r.paymentId!));
  if (!r) return "/portal/fees";
  if (!r.paid) return `/portal/fees?pay=${notPaid}`;
  if (!r.paymentId) return "/portal/fees?pay=noReceipt";
  return `/portal/fees?pay=done&receipt=${r.paymentId}`;
}
