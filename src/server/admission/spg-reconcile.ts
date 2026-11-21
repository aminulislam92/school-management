// The reconcile job for the Sonali Payment Gateway (/api/cron/payment-reconcile, every 15
// minutes): a payer who closed the browser on SPG's page never comes back to our return address,
// so their try would stay PENDING. Every SPG try from the last two days that isn't decided — still
// PENDING, or closed only because the browser said "cancel" / "failed" — is asked again at SPG.
// Paid → VERIFIED (and for fees the receipt and its SMS), as on the return. A try still PENDING
// after two days is closed ("expired"). Safe to run any number of times.
import "server-only";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { finishFeeSpg } from "@/server/fees/online";
import { receiptSms, tryAutoSms } from "@/server/sms/auto";
import { finishSpgPayment, SPG_BROWSER_NOTE } from "./payments";
import type { Fetcher } from "./sslcommerz";

const QUIET_MS = 10 * 60_000; // the payer may still be on SPG's page
const WINDOW_MS = 2 * 24 * 3600_000;

export async function reconcileSpg(now = new Date(), fetcher?: Fetcher) {
  const from = new Date(now.getTime() - WINDOW_MS);
  const until = new Date(now.getTime() - QUIET_MS);
  const open = { method: "SPG" as const, createdAt: { gte: from, lte: until }, OR: [{ status: "PENDING" as const }, { status: "FAILED" as const, note: { startsWith: SPG_BROWSER_NOTE } }] };
  // a system job: plain db to find them, then each school's own sdb
  const [adm, fees] = await Promise.all([
    db.admissionPayment.findMany({ where: open, select: { schoolId: true, tranId: true }, take: 500 }),
    db.feeOnlinePayment.findMany({ where: open, select: { schoolId: true, tranId: true }, take: 500 }),
  ]);
  let paid = 0;
  let errors = 0;
  // one try that goes wrong never stops the others (it is asked again next time)
  const each = async <T,>(work: () => Promise<T>) => {
    try {
      return await work();
    } catch (e) {
      errors++;
      console.error("[spg-reconcile]", e instanceof Error ? e.message : e);
      return null;
    }
  };
  for (const p of adm) {
    if (!p.tranId) continue;
    const r = await each(() => finishSpgPayment(forSchool(p.schoolId), p.schoolId, p.tranId!, "job", fetcher, now));
    if (r?.paid) paid++;
  }
  const schools = new Map<number, { id: number; nameBn: string; nameEn: string }>();
  for (const p of fees) {
    const sdb = forSchool(p.schoolId);
    const r = await each(() => finishFeeSpg(sdb, p.schoolId, p.tranId, "job", fetcher, now));
    if (!r?.paid) continue;
    paid++;
    if (r.fresh && r.paymentId) {
      const s = schools.get(p.schoolId) ?? (await db.school.findUniqueOrThrow({ where: { id: p.schoolId }, select: { id: true, nameBn: true, nameEn: true } }));
      schools.set(p.schoolId, s);
      await tryAutoSms(() => receiptSms(sdb, s, r.paymentId!));
    }
  }
  // two days on SPG's page and still nothing: closed (a payment SPG confirms later still counts on its return)
  const old = { method: "SPG" as const, status: "PENDING" as const, createdAt: { lt: from } };
  const [a, f] = await Promise.all([
    db.admissionPayment.updateMany({ where: old, data: { status: "FAILED", note: "expired" } }),
    db.feeOnlinePayment.updateMany({ where: old, data: { status: "FAILED", note: "expired" } }),
  ]);
  return { asked: adm.length + fees.length, paid, errors, expired: a.count + f.count };
}
