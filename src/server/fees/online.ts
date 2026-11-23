// Guardians paying fees online from the portal through the school's own SSLCommerz store or bKash
// merchant account (the same keys as the admission fee; switched on for fees apart). Money goes
// straight to the school; we never hold it.
//
//   startFeePayment   a PENDING try (our own tranId) and the gateway's page to send the guardian to
//   finishFeeSsl      SSLCommerz sent them back / notified us: ask its Order Validation API
//   finishFeeBkash    bKash sent them back: execute (and if unclear ask the status) from our server
//   finishFeeSpg      Sonali Payment Gateway sent them back (or the reconcile job asks): its verification API
//   closeFeeTry       cancelled / failed
//
// The gateway's own answer, for our tranId and the exact amount, is the only proof. Then the money
// becomes a normal receipt (collectPayment: late fee first, oldest month first) by the guardian,
// method SSLCOMMERZ / BKASH_PGW. If the invoices changed meanwhile so the amount no longer fits
// (the office took the same months in cash), the try stays VERIFIED without a receipt and the
// office sees it on /admin/fees/online. Always called with `sdb`.
import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { toDhakaYmd } from "@/lib/dates";
import { amountText, parseAmount } from "@/lib/money";
import { audit } from "@/server/audit";
import { createBkashPayment, executeBkashPayment, queryBkashPayment } from "@/server/admission/bkash";
import { bkashAccount, spgAccount, sslStore } from "@/server/admission/gateway-accounts";
import { bkashPaid, GATEWAY_MIN, gatewayPaid, type GatewayMethod } from "@/server/admission/pay-schema";
import { gatewaysReady, paySettings, SPG_BROWSER_NOTE, spgOutcome } from "@/server/admission/payments";
import { createSpgPayment, verifySpgPayment } from "@/server/admission/spg";
import { startSession, validatePayment, type Fetcher } from "@/server/admission/sslcommerz";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { collectPayment, openInvoices } from "./payments";
import { notify } from "@/server/notifications/notify";

/** Tries one enrollment may start in a day (a guardian pressing again and again, a script). */
export const FEE_TRIES_PER_DAY = 10;

/** What the portal offers for fees: the online ways switched on and filled in, and cash at the office. */
export async function feePayOptions(sdb: SchoolDb) {
  const s = await paySettings(sdb);
  return { gateways: gatewaysReady(s, "fees"), cash: s?.feeCashEnabled ?? true, instructions: s?.feeInstructions ?? null };
}

/** What one enrollment still owes (all its open invoices). */
export async function enrollmentDue(sdb: SchoolDb, enrollmentId: number) {
  const open = (await openInvoices(sdb, enrollmentId)).filter((i) => !i.upcoming); // months to come: paid at the office
  return { open, due: fromPaisa(open.reduce((s, i) => s + toPaisa(i.due), 0)) };
}

export type FeeStartRefusal = "nothingDue" | "amount" | "small" | "tooMuch" | "tries" | "off" | "gateway";

/**
 * Start paying online. The caller has checked that the user is a guardian of this enrollment's
 * student. `origin` is the school's site, where the gateway sends the guardian (and SSLCommerz its
 * notification) back. `rawAmount` as typed: from ৳10 up to what is owed.
 */
export async function startFeePayment(
  sdb: SchoolDb, schoolId: number, user: { id: number; phone: string; email: string; name: string },
  enrollmentId: number, rawAmount: string, via: GatewayMethod, origin: string, fetcher?: Fetcher, now = new Date(),
): Promise<{ ok: true; url: string } | { ok: false; error: FeeStartRefusal }> {
  const { due } = await enrollmentDue(sdb, enrollmentId);
  if (toPaisa(due) <= 0) return { ok: false, error: "nothingDue" };
  const amount = parseAmount(rawAmount);
  if (!amount || toPaisa(amount) <= 0) return { ok: false, error: "amount" };
  if (toPaisa(amount) < GATEWAY_MIN * 100) return { ok: false, error: "small" };
  if (toPaisa(amount) > toPaisa(due)) return { ok: false, error: "tooMuch" };
  const tries = await sdb.feeOnlinePayment.count({ where: { enrollmentId, createdAt: { gte: new Date(now.getTime() - 24 * 3600_000) } } });
  if (tries >= FEE_TRIES_PER_DAY) return { ok: false, error: "tries" };
  const ssl = via === "SSLCOMMERZ" ? await sslStore(sdb, "fees") : null;
  const bkash = via === "BKASH_PGW" ? await bkashAccount(sdb, "fees") : null;
  const spg = via === "SPG" ? await spgAccount(sdb, "fees") : null;
  if (!ssl && !bkash && !spg) return { ok: false, error: "off" };

  const e = await sdb.enrollment.findUnique({ where: { id: enrollmentId }, select: { student: { select: { studentCode: true, nameEn: true, presentAddress: true } } } });
  if (!e) return { ok: false, error: "nothingDue" };
  const tranId = `FEE${schoolId}T${randomBytes(9).toString("hex").toUpperCase()}`;
  const total = Number(amount).toFixed(2);
  const p = await sdb.feeOnlinePayment.create({ data: { schoolId, enrollmentId, userId: user.id, method: via, amount: new Prisma.Decimal(total), tranId, createdAt: now } });
  const failed = async (reason: string) => {
    await sdb.feeOnlinePayment.update({ where: { id: p.id }, data: { status: "FAILED", note: reason.slice(0, 200) } });
    return { ok: false as const, error: "gateway" as const };
  };

  if (spg) {
    const r = await createSpgPayment(spg, {
      invoice: tranId, amount: total, date: toDhakaYmd(now), name: user.name || e.student.nameEn, phone: user.phone, email: user.email,
      returnURL: `${origin}/api/fees/spg/return?t=${tranId}`,
    }, fetcher);
    if (!r.ok) return failed(r.reason);
    await sdb.feeOnlinePayment.update({ where: { id: p.id }, data: { gatewayRef: r.session.slice(0, 80) } });
    return { ok: true, url: r.url };
  }
  if (bkash) {
    const r = await createBkashPayment(bkash, { invoice: tranId, amount: total, payer: user.phone, callbackURL: `${origin}/api/fees/bkash/callback` }, fetcher);
    if (!r.ok) return failed(r.reason);
    await sdb.feeOnlinePayment.update({ where: { id: p.id }, data: { gatewayRef: r.paymentID } });
    return { ok: true, url: r.url };
  }
  const back = (r: string) => `${origin}/api/fees/sslcommerz/${r}`;
  const r = await startSession(ssl!, {
    tranId, amount: total, product: `School fees ${e.student.studentCode}`,
    urls: { success: back("success"), fail: back("fail"), cancel: back("cancel"), ipn: back("ipn") },
    customer: { name: user.name || e.student.nameEn, phone: user.phone, email: user.email, address: e.student.presentAddress || "Bangladesh" },
  }, fetcher);
  if (!r.ok) return failed(r.reason);
  return { ok: true, url: r.url };
}

const trySelect = { id: true, status: true, method: true, amount: true, tranId: true, gatewayRef: true, enrollmentId: true, userId: true, paymentId: true } as const;
type Try = Prisma.FeeOnlinePaymentGetPayload<{ select: typeof trySelect }>;

/** What the guardian lands on: paid (with the receipt, when it could be made) or not; `fresh` = this call made the receipt. */
export type FeeFinish = { paid: boolean; paymentId: number | null; enrollmentId: number; fresh?: boolean; waiting?: boolean };

/**
 * The gateway confirmed the money: the try VERIFIED (once — the redirect and the notification
 * may both come), then the receipt over the open invoices, oldest first.
 */
async function markPaid(sdb: SchoolDb, schoolId: number, p: Try, ref: { gatewayRef?: string; trxId: string | null }, now: Date): Promise<FeeFinish> {
  const n = await sdb.feeOnlinePayment.updateMany({
    where: { id: p.id, status: { in: ["PENDING", "FAILED"] } },
    data: { status: "VERIFIED", verifiedAt: now, trxId: ref.trxId?.slice(0, 100) || null, note: null, ...(ref.gatewayRef ? { gatewayRef: ref.gatewayRef } : {}) },
  });
  if (n.count === 0) {
    const again = await sdb.feeOnlinePayment.findUnique({ where: { id: p.id }, select: { paymentId: true } });
    return { paid: true, paymentId: again?.paymentId ?? null, enrollmentId: p.enrollmentId };
  }
  // T14.3: the accounts (once: only the call that turned it VERIFIED gets here)
  const e = await sdb.enrollment.findUnique({ where: { id: p.enrollmentId }, select: { student: { select: { nameBn: true } } } });
  await sdb.$transaction((tx) => notify(tx, { schoolId, to: { permission: "report.finance" }, kind: "fee.paidOnline", params: { name: e?.student.nameBn ?? "", amount: Number(amountText(p.amount)) }, link: "/admin/fees/online", refKey: `feeonline:${p.id}` }));
  const { open } = await enrollmentDue(sdb, p.enrollmentId);
  const r = await collectPayment(
    sdb, schoolId,
    { enrollmentId: p.enrollmentId, invoiceIds: open.map((i) => i.id), amount: amountText(p.amount), method: p.method, trxId: ref.trxId || p.tranId, paidOn: toDhakaYmd(now) },
    p.userId, toDhakaYmd(now), { online: true },
  );
  if (r.ok) {
    await sdb.feeOnlinePayment.update({ where: { id: p.id }, data: { paymentId: r.paymentId } });
    return { paid: true, paymentId: r.paymentId, enrollmentId: p.enrollmentId, fresh: true };
  }
  // the money is in, but it no longer fits the invoices: the office makes the receipt
  await sdb.$transaction(async (tx) => {
    await tx.feeOnlinePayment.update({ where: { id: p.id }, data: { note: `noReceipt:${r.error}` } });
    await audit(tx, { schoolId, userId: p.userId, action: "UPDATE", entity: "FeeOnlinePayment", entityId: p.id, after: { status: "VERIFIED", receipt: "none", reason: r.error, amount: amountText(p.amount), tranId: p.tranId } });
  });
  return { paid: true, paymentId: null, enrollmentId: p.enrollmentId };
}

/** SSLCommerz sent the guardian back (or notified us). Nothing it posts is trusted: its validation API decides. */
export async function finishFeeSsl(sdb: SchoolDb, schoolId: number, tranId: string, valId: string | null, fetcher?: Fetcher, now = new Date()): Promise<FeeFinish | null> {
  const p = await sdb.feeOnlinePayment.findUnique({ where: { tranId }, select: trySelect });
  if (!p || p.method !== "SSLCOMMERZ") return null;
  if (p.status === "VERIFIED") return { paid: true, paymentId: p.paymentId, enrollmentId: p.enrollmentId };
  if (!valId) return { paid: false, paymentId: null, enrollmentId: p.enrollmentId };
  const s = await sslStore(sdb, "fees");
  if (!s) return { paid: false, paymentId: null, enrollmentId: p.enrollmentId };
  const answer = await validatePayment(s, valId, fetcher);
  if (!answer) return { paid: false, paymentId: null, enrollmentId: p.enrollmentId }; // couldn't ask: the notification may try again
  if (!gatewayPaid(answer, { tranId, amount: amountText(p.amount) })) {
    await sdb.feeOnlinePayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", gatewayRef: valId, note: String(answer.status ?? "").slice(0, 200) } });
    return { paid: false, paymentId: null, enrollmentId: p.enrollmentId };
  }
  return markPaid(sdb, schoolId, p, { gatewayRef: valId, trxId: String(answer.bank_tran_id ?? "") || null }, now);
}

/** bKash sent the guardian back. The status in the address is never trusted: our server executes and checks. */
export async function finishFeeBkash(sdb: SchoolDb, schoolId: number, paymentID: string, status: string, fetcher?: Fetcher, now = new Date()): Promise<FeeFinish | null> {
  const p = await sdb.feeOnlinePayment.findFirst({ where: { gatewayRef: paymentID, method: "BKASH_PGW" }, select: trySelect });
  if (!p) return null;
  if (p.status === "VERIFIED") return { paid: true, paymentId: p.paymentId, enrollmentId: p.enrollmentId };
  const notPaid = { paid: false, paymentId: null, enrollmentId: p.enrollmentId };
  if (status !== "success") {
    await sdb.feeOnlinePayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", note: status === "cancel" ? "cancelled" : "failed" } });
    return notPaid;
  }
  const account = await bkashAccount(sdb, "fees");
  if (!account) return notPaid;
  const expect = { tranId: p.tranId, amount: amountText(p.amount) };
  let answer = await executeBkashPayment(account, paymentID, fetcher);
  if (!answer || !bkashPaid(answer, expect)) answer = (await queryBkashPayment(account, paymentID, fetcher)) ?? answer;
  if (!answer) return notPaid; // couldn't ask: stays PENDING
  if (!bkashPaid(answer, expect)) {
    await sdb.feeOnlinePayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", note: String(answer.transactionStatus ?? answer.statusMessage ?? "").slice(0, 200) } });
    return notPaid;
  }
  return markPaid(sdb, schoolId, p, { trxId: String(answer.trxID) }, now);
}

/**
 * Sonali Payment Gateway sent the guardian back (`mode` from its address: never trusted) or the
 * reconcile job asks ("job"). Only SPG's verification answer for our invoice and the exact amount
 * makes the receipt; undecided stays PENDING (`waiting`) for the job.
 */
export async function finishFeeSpg(sdb: SchoolDb, schoolId: number, tranId: string, mode: string, fetcher?: Fetcher, now = new Date()): Promise<FeeFinish | null> {
  const p = await sdb.feeOnlinePayment.findUnique({ where: { tranId }, select: trySelect });
  if (!p || p.method !== "SPG") return null;
  if (p.status === "VERIFIED") return { paid: true, paymentId: p.paymentId, enrollmentId: p.enrollmentId };
  const notPaid = { paid: false, paymentId: null, enrollmentId: p.enrollmentId };
  const account = await spgAccount(sdb, "fees");
  if (!account) return notPaid;
  const answer = await verifySpgPayment(account, { session: p.gatewayRef ?? tranId, invoice: tranId }, fetcher);
  const out = spgOutcome(answer, { tranId, amount: amountText(p.amount) });
  if (out === "paid") return markPaid(sdb, schoolId, p, { trxId: answer!.trxId }, now);
  const gaveUp = mode === "cancel" || mode === "failed";
  if (out === "failed" || gaveUp) {
    const note = out === "failed" ? `spg:${answer!.status.toLowerCase()}${answer!.status === "PAID" ? ` ${answer!.amount}` : ""}` : `${SPG_BROWSER_NOTE}${mode}`;
    await sdb.feeOnlinePayment.updateMany({ where: { id: p.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "FAILED", note } });
    return notPaid;
  }
  return { ...notPaid, waiting: true };
}

/** The guardian cancelled or the gateway failed (a later valid notification still counts). */
export async function closeFeeTry(sdb: SchoolDb, tranId: string, why: string): Promise<FeeFinish | null> {
  const p = await sdb.feeOnlinePayment.findUnique({ where: { tranId }, select: { id: true, enrollmentId: true } });
  if (!p) return null;
  await sdb.feeOnlinePayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", note: why } });
  return { paid: false, paymentId: null, enrollmentId: p.enrollmentId };
}

/** The office's list: recent online tries, newest first; `problem` = paid but without a receipt. */
export async function listFeeOnlinePayments(sdb: SchoolDb, { problemsOnly = false, take = 200 } = {}) {
  const rows = await sdb.feeOnlinePayment.findMany({
    where: problemsOnly ? { status: "VERIFIED", paymentId: null } : {},
    orderBy: { id: "desc" },
    take,
    select: { id: true, method: true, amount: true, status: true, tranId: true, trxId: true, note: true, createdAt: true, verifiedAt: true, enrollmentId: true, payment: { select: { id: true, receiptNo: true } } },
  });
  const enrollments = await sdb.enrollment.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.enrollmentId))] } },
    select: { id: true, roll: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: { studentCode: true, nameBn: true, nameEn: true } } },
  });
  const byId = new Map(enrollments.map((e) => [e.id, e]));
  return rows.map((r) => ({ ...r, amount: amountText(r.amount), problem: r.status === "VERIFIED" && !r.payment, enrollment: byId.get(r.enrollmentId) ?? null }));
}
