// The application fee and the school's decision (T6.10). Always `sdb`.
//
// A parent pays in one of three ways, and each ends the same: a VERIFIED payment of the seat's
// fee, and the application moves SUBMITTED → PAID ("accepted").
//   SSLCommerz   the school's own store (cards, mobile banking); VERIFIED only after its Order
//                Validation API says the money is there (the browser's word is never enough).
//   bKash        the school's own merchant account (Tokenized Checkout); VERIFIED only after
//                our server executes the payment (or asks its status) and bKash says completed.
//   SPG          the school's Sonali Payment Gateway (Sonali Bank); SPG adds its charge for the
//                payer on its own page. VERIFIED only after SPG's verification API says paid,
//                for our invoice and the exact fee (the return address's Mode is never trusted);
//                a payment left unclear is asked again by /api/cron/payment-reconcile.
//   Cash         paid at the office; the office records it.
// Send Money with a TrxID is no longer offered; a TrxID from before still waiting can be
// verified or refused by the office.
// A free seat (fee 0) is accepted by the office. The office can reject an application (with a
// reason the parent sees) and open it again. Every change is in the AuditLog.
// T10.3: the same gateways take a chosen child's admission fee (purpose ADMISSION,
// admission-fee.ts); its VERIFIED payment confirms the admission instead of accepting.
import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma, type AdmissionPayMethod, type AdmissionPayPurpose } from "@prisma/client";
import { toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import { seal } from "@/server/crypto/secret-box";
import type { SchoolDb } from "@/server/db/school-db";
import { createBkashPayment, executeBkashPayment, queryBkashPayment } from "./bkash";
import { bkashAccount, spgAccount, sslStore } from "./gateway-accounts";
import { bkashPaid, GATEWAY_METHODS, GATEWAY_MIN, gatewayPaid, spgPaid, type GatewayMethod, type PaySettingsInput, type SpgAnswer } from "./pay-schema";
import { createSpgPayment, verifySpgPayment } from "./spg";
import { startSession, validatePayment, type Fetcher } from "./sslcommerz";

// ── The school's settings ──────────────────────────────────────────────

/** The settings without their secrets (only whether each one is saved). */
export async function paySettings(sdb: SchoolDb) {
  const s = await sdb.admissionPaySetting.findFirst();
  if (!s) return null;
  const { sslStorePass, bkashAppSecret, bkashPassword, spgPassword, ...rest } = s;
  return { ...rest, hasPass: !!sslStorePass, hasBkashSecret: !!bkashAppSecret, hasBkashPassword: !!bkashPassword, hasSpgPassword: !!spgPassword };
}
export type PaySettings = NonNullable<Awaited<ReturnType<typeof paySettings>>>;

/** The online ways this school has switched on and filled in (for the admission fee, or for fees in the portal). */
export const gatewaysReady = (s: PaySettings | null, use: "admission" | "fees" = "admission"): GatewayMethod[] => [
  ...((use === "admission" ? s?.sslEnabled : s?.feeSslEnabled) && s?.sslStoreId && s.hasPass ? (["SSLCOMMERZ"] as const) : []),
  ...((use === "admission" ? s?.bkashEnabled : s?.feeBkashEnabled) && s?.bkashAppKey && s.bkashUsername && s.hasBkashSecret && s.hasBkashPassword ? (["BKASH_PGW"] as const) : []),
  ...((use === "admission" ? s?.spgEnabled : s?.feeSpgEnabled) && s?.spgUsername && s.spgAccountNo && s.hasSpgPassword ? (["SPG"] as const) : []),
];

export async function savePaySettings(sdb: SchoolDb, schoolId: number, input: PaySettingsInput, actorId: number) {
  const before = await sdb.admissionPaySetting.findFirst();
  const { sslStorePass, bkashAppSecret, bkashPassword, spgPassword, ...data } = input;
  const row = {
    ...data,
    ...(sslStorePass ? { sslStorePass: seal(sslStorePass) } : {}),
    ...(bkashAppSecret ? { bkashAppSecret: seal(bkashAppSecret) } : {}),
    ...(bkashPassword ? { bkashPassword: seal(bkashPassword) } : {}),
    ...(spgPassword ? { spgPassword: seal(spgPassword) } : {}),
  };
  const shown = (x: Partial<PaySettingsInput> | null) =>
    x ? { cash: x.cashEnabled, feeCash: x.feeCashEnabled, feeSslcommerz: x.feeSslEnabled, feeBkash: x.feeBkashEnabled, sslcommerz: x.sslEnabled, store: x.sslStoreId, sslSandbox: x.sslSandbox, bkash: x.bkashEnabled, bkashAppKey: x.bkashAppKey, bkashUser: x.bkashUsername, bkashSandbox: x.bkashSandbox, spg: x.spgEnabled, feeSpg: x.feeSpgEnabled, spgUser: x.spgUsername, spgAccount: x.spgAccountNo, spgSandbox: x.spgSandbox } : undefined;
  await sdb.$transaction(async (tx) => {
    if (before) await tx.admissionPaySetting.update({ where: { id: before.id }, data: row });
    else await tx.admissionPaySetting.create({ data: { schoolId, ...row } });
    await audit(tx, {
      schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "AdmissionPaySetting", entityId: schoolId,
      before: shown(before),
      // never the secrets themselves
      after: { ...shown(input), ...(sslStorePass ? { password: "changed" } : {}), ...(bkashAppSecret ? { bkashSecret: "changed" } : {}), ...(bkashPassword ? { bkashPassword: "changed" } : {}), ...(spgPassword ? { spgPassword: "changed" } : {}) },
    });
  });
}

// ── What a parent sees ─────────────────────────────────────────────────

// the application fee only (an admission fee, T10.3, is a payment of its own)
const appSelect = { id: true, appNo: true, status: true, phone: true, nameEn: true, address: true, seat: { select: { fee: true } }, payments: { where: { purpose: "APPLICATION" }, orderBy: { id: "desc" }, select: { id: true, method: true, status: true, amount: true, trxId: true, senderPhone: true, note: true, createdAt: true, verifiedAt: true } } } as const;

const isGateway = (m: AdmissionPayMethod) => (GATEWAY_METHODS as readonly string[]).includes(m);
/** Online tries per application and gateway before the parent must call the school. */
const GATEWAY_TRIES = 10;

/** Where the fee stands for an application: what is owed, what is waiting, whether it may be paid. */
export function feeState<P extends { method: AdmissionPayMethod; status: string; purpose?: AdmissionPayPurpose }>(a: { status: string; seat: { fee: { toString(): string } }; payments: P[] }) {
  const fee = a.seat.fee.toString();
  const free = Number(fee) === 0;
  const pays = a.payments.filter((p) => p.purpose !== "ADMISSION"); // the application fee only (T10.3)
  const verified = pays.find((p) => p.status === "VERIFIED") ?? null;
  // an old Send Money TrxID the office hasn't checked yet (a gateway try left open isn't "waiting")
  const pending = pays.find((p) => p.status === "PENDING" && !isGateway(p.method) && p.method !== "CASH") ?? null;
  const canPay = a.status === "SUBMITTED" && !free && !verified && !pending;
  return { fee, free, verified, pending, canPay };
}

/** The fee in one word, for lists and files: free, paid, waiting (a TrxID to check), due, or none (rejected / decided). */
export function feeWord<P extends { method: AdmissionPayMethod; status: string; purpose?: AdmissionPayPurpose }>(a: { status: string; seat: { fee: { toString(): string } }; payments: P[] }) {
  const st = feeState(a);
  return st.free ? "free" : st.verified ? "paid" : st.pending ? "waiting" : a.status === "SUBMITTED" ? "due" : "none";
}

export async function applicationPayments(sdb: SchoolDb, token: string) {
  return sdb.admissionApplication.findUnique({ where: { token }, select: appSelect });
}

// ── The office ─────────────────────────────────────────────────────────

/** What an SMS to the parent needs after a decision. */
export type Decided = { applicationId: number; appNo: string; phone: string; decidedAt: Date };
type Result = { ok: true; decided: Decided | null } | { ok: false; error: string };

type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];

async function accept(tx: Tx, a: { id: number; status: string }, actorId: number, now: Date) {
  if (a.status !== "SUBMITTED") return false;
  await tx.admissionApplication.update({ where: { id: a.id }, data: { status: "PAID", decidedById: actorId, decidedAt: now, decisionNote: null } });
  return true;
}

/** The office found the TrxID in its wallet: the payment is good and the application accepted. */
export async function verifyPayment(sdb: SchoolDb, schoolId: number, paymentId: number, actorId: number, now = new Date()): Promise<Result> {
  const p = await sdb.admissionPayment.findUnique({ where: { id: paymentId }, select: { id: true, status: true, method: true, trxId: true, amount: true, application: { select: { id: true, appNo: true, status: true, phone: true } } } });
  if (!p) return { ok: false, error: "notFound" };
  if (p.status !== "PENDING" || isGateway(p.method) || p.method === "CASH") return { ok: false, error: "notPending" };
  const accepted = await sdb.$transaction(async (tx) => {
    await tx.admissionPayment.update({ where: { id: p.id }, data: { status: "VERIFIED", verifiedById: actorId, verifiedAt: now, note: null } });
    const yes = await accept(tx, p.application, actorId, now);
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionPayment", entityId: p.id, before: { status: "PENDING" }, after: { status: "VERIFIED", app: p.application.appNo, method: p.method, trxId: p.trxId, amount: p.amount.toString() } });
    return yes;
  });
  return { ok: true, decided: accepted ? { applicationId: p.application.id, appNo: p.application.appNo, phone: p.application.phone, decidedAt: now } : null };
}

/** The TrxID wasn't found (or the amount was short): the parent sees the reason and may send again. */
export async function rejectPayment(sdb: SchoolDb, schoolId: number, paymentId: number, reason: string, actorId: number, now = new Date()): Promise<Result> {
  const p = await sdb.admissionPayment.findUnique({ where: { id: paymentId }, select: { id: true, status: true, method: true, trxId: true, application: { select: { appNo: true } } } });
  if (!p) return { ok: false, error: "notFound" };
  if (p.status !== "PENDING" || isGateway(p.method) || p.method === "CASH") return { ok: false, error: "notPending" };
  await sdb.$transaction(async (tx) => {
    await tx.admissionPayment.update({ where: { id: p.id }, data: { status: "REJECTED", note: reason, verifiedById: actorId, verifiedAt: now } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionPayment", entityId: p.id, before: { status: "PENDING" }, after: { status: "REJECTED", app: p.application.appNo, trxId: p.trxId, reason } });
  });
  return { ok: true, decided: null };
}

/** Paid in cash at the office. */
export async function recordCash(sdb: SchoolDb, schoolId: number, applicationId: number, note: string | null, actorId: number, now = new Date()): Promise<Result> {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: { ...appSelect } });
  if (!a) return { ok: false, error: "notFound" };
  const st = feeState(a);
  if (a.status !== "SUBMITTED" || st.free || st.verified) return { ok: false, error: "notOwed" };
  await sdb.$transaction(async (tx) => {
    // an old TrxID still waiting, or an online try left open, is set aside: the money came in cash
    await tx.admissionPayment.updateMany({ where: { applicationId: a.id, status: "PENDING" }, data: { status: "REJECTED", note: "cash" } });
    const p = await tx.admissionPayment.create({ data: { schoolId, applicationId: a.id, method: "CASH", status: "VERIFIED", amount: st.fee, note, verifiedById: actorId, verifiedAt: now } });
    await accept(tx, a, actorId, now);
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "AdmissionPayment", entityId: p.id, after: { app: a.appNo, method: "CASH", amount: st.fee, note } });
  });
  return { ok: true, decided: { applicationId: a.id, appNo: a.appNo, phone: a.phone, decidedAt: now } };
}

/** Accept a free application (a paid one is accepted when its payment is verified). */
export async function acceptApplication(sdb: SchoolDb, schoolId: number, applicationId: number, actorId: number, now = new Date()): Promise<Result> {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: appSelect });
  if (!a) return { ok: false, error: "notFound" };
  const st = feeState(a);
  if (a.status !== "SUBMITTED") return { ok: false, error: "notSubmitted" };
  if (!st.free && !st.verified) return { ok: false, error: "unpaid" };
  await sdb.$transaction(async (tx) => {
    await accept(tx, a, actorId, now);
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionApplication", entityId: a.id, before: { status: a.status }, after: { status: "PAID", app: a.appNo } });
  });
  return { ok: true, decided: { applicationId: a.id, appNo: a.appNo, phone: a.phone, decidedAt: now } };
}

/** Not accepted (wrong information, age, a fake TrxID …): the reason is shown to the parent. */
export async function rejectApplication(sdb: SchoolDb, schoolId: number, applicationId: number, reason: string, actorId: number, now = new Date()): Promise<Result> {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: { id: true, appNo: true, status: true, phone: true } });
  if (!a) return { ok: false, error: "notFound" };
  if (a.status !== "SUBMITTED" && a.status !== "PAID") return { ok: false, error: "decided" };
  await sdb.$transaction(async (tx) => {
    await tx.admissionApplication.update({ where: { id: a.id }, data: { status: "REJECTED", decisionNote: reason, decidedById: actorId, decidedAt: now } });
    await tx.admissionPayment.updateMany({ where: { applicationId: a.id, status: "PENDING" }, data: { status: "REJECTED", note: reason } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionApplication", entityId: a.id, before: { status: a.status }, after: { status: "REJECTED", app: a.appNo, reason } });
  });
  return { ok: true, decided: { applicationId: a.id, appNo: a.appNo, phone: a.phone, decidedAt: now } };
}

/** A rejection was a mistake: back to accepted if its fee is in (or it is free and was accepted), else submitted. */
export async function reopenApplication(sdb: SchoolDb, schoolId: number, applicationId: number, actorId: number, now = new Date()): Promise<Result> {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: appSelect });
  if (!a) return { ok: false, error: "notFound" };
  if (a.status !== "REJECTED") return { ok: false, error: "notRejected" };
  const back = feeState({ ...a, status: "SUBMITTED" }).verified ? "PAID" : "SUBMITTED";
  await sdb.$transaction(async (tx) => {
    await tx.admissionApplication.update({ where: { id: a.id }, data: { status: back, decisionNote: null, decidedById: actorId, decidedAt: now } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionApplication", entityId: a.id, before: { status: "REJECTED" }, after: { status: back, app: a.appNo } });
  });
  return { ok: true, decided: null };
}

// ── The online gateways ────────────────────────────────────────────────

export type StartRefusal = "notFound" | "notOwed" | "waiting" | "off" | "small" | "tries" | "gateway" | "late";

/**
 * Start paying online: a PENDING payment with our own id (tranId), and the gateway's page to
 * send the parent to. `origin` is this school's site ("https://abc.yourapp.com"), where the
 * gateway sends the parent (and SSLCommerz its notification) back.
 */
export async function startGatewayPayment(
  sdb: SchoolDb, schoolId: number, token: string, origin: string, contact: { email: string }, via: GatewayMethod = "SSLCOMMERZ", fetcher?: Fetcher,
): Promise<{ ok: true; url: string } | { ok: false; error: StartRefusal }> {
  const a = await sdb.admissionApplication.findUnique({ where: { token }, select: appSelect });
  if (!a) return { ok: false, error: "notFound" };
  const st = feeState(a);
  if (st.pending) return { ok: false, error: "waiting" };
  if (!st.canPay) return { ok: false, error: "notOwed" };
  if (Number(st.fee) < GATEWAY_MIN) return { ok: false, error: "small" };
  if (a.payments.filter((p) => p.method === via).length >= GATEWAY_TRIES) return { ok: false, error: "tries" };
  return openGateway(sdb, schoolId, a, via, st.fee, `Admission application fee ${a.appNo}`, origin, contact, { purpose: "APPLICATION" }, fetcher);
}

/**
 * A PENDING payment with our own id, and the gateway's page to send the parent to (shared by the
 * application fee and the admission fee, T10.3).
 */
export async function openGateway(
  sdb: SchoolDb, schoolId: number, a: { id: number; appNo: string; phone: string; nameEn: string; address: string },
  via: GatewayMethod, fee: string, product: string, origin: string, contact: { email: string },
  extra: { purpose: AdmissionPayPurpose; lines?: Prisma.InputJsonValue }, fetcher?: Fetcher,
): Promise<{ ok: true; url: string } | { ok: false; error: StartRefusal }> {
  const ssl = via === "SSLCOMMERZ" ? await sslStore(sdb, "admission") : null;
  const bkash = via === "BKASH_PGW" ? await bkashAccount(sdb, "admission") : null;
  const spg = via === "SPG" ? await spgAccount(sdb, "admission") : null;
  if (!ssl && !bkash && !spg) return { ok: false, error: "off" };
  const tranId = `ADM${schoolId}T${randomBytes(9).toString("hex").toUpperCase()}`;
  const p = await sdb.admissionPayment.create({ data: { schoolId, applicationId: a.id, method: via, amount: fee, tranId, purpose: extra.purpose, ...(extra.lines ? { lines: extra.lines } : {}) } });
  const amount = Number(fee).toFixed(2);
  const failed = async (reason: string) => {
    await sdb.admissionPayment.update({ where: { id: p.id }, data: { status: "FAILED", note: reason } });
    return { ok: false as const, error: "gateway" as const };
  };

  if (spg) {
    const r = await createSpgPayment(spg, {
      invoice: tranId, amount, date: toDhakaYmd(new Date()), name: a.nameEn, phone: a.phone, email: contact.email,
      returnURL: `${origin}/api/admission/spg/return?t=${tranId}`,
    }, fetcher);
    if (!r.ok) return failed(r.reason);
    await sdb.admissionPayment.update({ where: { id: p.id }, data: { valId: r.session } });
    return { ok: true, url: r.url };
  }
  if (bkash) {
    const r = await createBkashPayment(bkash, { invoice: tranId, amount, payer: a.phone, callbackURL: `${origin}/api/admission/bkash/callback` }, fetcher);
    if (!r.ok) return failed(r.reason);
    await sdb.admissionPayment.update({ where: { id: p.id }, data: { valId: r.paymentID } });
    return { ok: true, url: r.url };
  }
  const back = (r: string) => `${origin}/api/admission/sslcommerz/${r}`;
  const r = await startSession(ssl!, {
    tranId, amount, product,
    urls: { success: back("success"), fail: back("fail"), cancel: back("cancel"), ipn: back("ipn") },
    customer: { name: a.nameEn, phone: a.phone, email: contact.email, address: a.address },
  }, fetcher);
  if (!r.ok) return failed(r.reason);
  return { ok: true, url: r.url };
}

/** The money is confirmed by the gateway itself: the payment VERIFIED and the application accepted (once). */
async function markPaid(
  sdb: SchoolDb, schoolId: number,
  p: { id: number; status: string; method: AdmissionPayMethod; amount: Prisma.Decimal; purpose: AdmissionPayPurpose; application: { id: number; appNo: string; status: string; studentId: number | null } },
  ref: { valId?: string; trxId: string | null }, now: Date,
) {
  await sdb.$transaction(async (tx) => {
    const n = await tx.admissionPayment.updateMany({ where: { id: p.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "VERIFIED", ...(ref.valId ? { valId: ref.valId } : {}), trxId: ref.trxId?.slice(0, 100) || null, verifiedAt: now, note: null } });
    if (n.count === 0) return; // the other callback got here first
    if (p.purpose === "ADMISSION") {
      // T10.3: the admission is confirmed (a child taken off meanwhile stays off: the office sees the money and refunds)
      await tx.admissionApplication.updateMany({ where: { id: p.application.id, status: "SELECTED", confirmedAt: null }, data: { confirmedAt: now } });
    } else if (p.application.status === "SUBMITTED") {
      await tx.admissionApplication.update({ where: { id: p.application.id }, data: { status: "PAID", decidedAt: now, decisionNote: null } });
    }
    await audit(tx, { schoolId, userId: null, action: "UPDATE", entity: "AdmissionPayment", entityId: p.id, before: { status: p.status }, after: { status: "VERIFIED", purpose: p.purpose, app: p.application.appNo, method: p.method, amount: p.amount.toFixed(2), trx: ref.trxId ?? "" } });
  });
}

const paymentSelect = { id: true, status: true, method: true, amount: true, tranId: true, valId: true, purpose: true, application: { select: { id: true, token: true, appNo: true, status: true, studentId: true } } } as const;

/**
 * SSLCommerz sent the parent back (or its notification came): ask the Order Validation API.
 * Only its answer makes the payment VERIFIED, and only for the amount we asked. Asking twice is
 * fine. Returns the application's token (to show the parent their copy).
 */
export async function finishGatewayPayment(sdb: SchoolDb, schoolId: number, tranId: string, valId: string | null, fetcher?: Fetcher, now = new Date()): Promise<{ token: string; paid: boolean } | null> {
  const p = await sdb.admissionPayment.findUnique({ where: { tranId }, select: paymentSelect });
  if (!p || p.method !== "SSLCOMMERZ") return null;
  const token = p.application.token;
  if (p.status === "VERIFIED") return { token, paid: true };
  if (!valId) return { token, paid: false };
  const s = await sslStore(sdb, "admission");
  if (!s) return { token, paid: false };
  const answer = await validatePayment(s, valId, fetcher);
  if (!answer) return { token, paid: false }; // couldn't ask: stays as it was, the notification may try again
  if (!gatewayPaid(answer, { tranId, amount: p.amount.toFixed(2) })) {
    await sdb.admissionPayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", valId, note: String(answer.status ?? "").slice(0, 100) } });
    return { token, paid: false };
  }
  await markPaid(sdb, schoolId, p, { valId, trxId: String(answer.bank_tran_id ?? "") || null }, now);
  return { token, paid: true };
}

/**
 * bKash sent the parent back with its paymentID and a status. The status in the address is
 * never trusted: on "success" our server executes the payment (and, if that answer is unclear,
 * asks its status); only "Completed" for our invoice and the exact amount makes it VERIFIED.
 */
export async function finishBkashPayment(sdb: SchoolDb, schoolId: number, paymentID: string, status: string, fetcher?: Fetcher, now = new Date()): Promise<{ token: string; paid: boolean } | null> {
  const p = await sdb.admissionPayment.findFirst({ where: { valId: paymentID, method: "BKASH_PGW" }, select: paymentSelect });
  if (!p || !p.tranId) return null;
  const token = p.application.token;
  if (p.status === "VERIFIED") return { token, paid: true };
  if (status !== "success") {
    await sdb.admissionPayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", note: status === "cancel" ? "cancelled" : "failed" } });
    return { token, paid: false };
  }
  const account = await bkashAccount(sdb, "admission");
  if (!account) return { token, paid: false };
  const expect = { tranId: p.tranId, amount: p.amount.toFixed(2) };
  let answer = await executeBkashPayment(account, paymentID, fetcher);
  // timed out, or already executed (a second click): ask what happened
  if (!answer || !bkashPaid(answer, expect)) answer = (await queryBkashPayment(account, paymentID, fetcher)) ?? answer;
  if (!answer) return { token, paid: false }; // couldn't ask: stays PENDING, the office can check bKash
  if (!bkashPaid(answer, expect)) {
    await sdb.admissionPayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", note: String(answer.transactionStatus ?? answer.statusMessage ?? "").slice(0, 100) } });
    return { token, paid: false };
  }
  await markPaid(sdb, schoolId, p, { trxId: String(answer.trxID) }, now);
  return { token, paid: true };
}

/** Browser-only failures are noted so: the reconcile job asks SPG about them again. */
export const SPG_BROWSER_NOTE = "mode:";

/**
 * What SPG's own answer means for a try that isn't VERIFIED: "paid" (the exact fee, ours),
 * "waiting" (not decided yet: stays PENDING, unless the payer came back saying they cancelled),
 * or "failed" (SPG says so, or paid a different amount: the office looks).
 */
export function spgOutcome(answer: SpgAnswer | null, expect: { tranId: string; amount: string }): "paid" | "waiting" | "failed" | "unknown" {
  if (!answer) return "unknown";
  if (spgPaid(answer, expect)) return "paid";
  if (answer.status === "PENDING" || answer.status === "UNKNOWN") return "waiting";
  return "failed";
}

/**
 * SPG sent the parent back (`mode` is what its address said: success, cancel, failed — never
 * trusted), or the reconcile job asks (`mode` "job"). Only SPG's verification answer for our
 * invoice and the exact fee makes it VERIFIED. Returns the application's token.
 */
export async function finishSpgPayment(sdb: SchoolDb, schoolId: number, tranId: string, mode: string, fetcher?: Fetcher, now = new Date()): Promise<{ token: string; paid: boolean; waiting: boolean } | null> {
  const p = await sdb.admissionPayment.findUnique({ where: { tranId }, select: paymentSelect });
  if (!p || p.method !== "SPG") return null;
  const token = p.application.token;
  if (p.status === "VERIFIED") return { token, paid: true, waiting: false };
  const account = await spgAccount(sdb, "admission");
  if (!account) return { token, paid: false, waiting: false };
  const expect = { tranId, amount: p.amount.toFixed(2) };
  const answer = await verifySpgPayment(account, { session: p.valId ?? tranId, invoice: tranId }, fetcher);
  const out = spgOutcome(answer, expect);
  if (out === "paid") {
    // one bank transaction pays one try only (AdmissionPayment's unique schoolId + method + trxId)
    const used = await sdb.admissionPayment.findFirst({ where: { method: "SPG", trxId: answer!.trxId!.slice(0, 100), id: { not: p.id } }, select: { id: true } });
    if (used) {
      await sdb.admissionPayment.updateMany({ where: { id: p.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "FAILED", note: "spg:trx used" } });
      return { token, paid: false, waiting: false };
    }
    await markPaid(sdb, schoolId, p, { trxId: answer!.trxId }, now);
    return { token, paid: true, waiting: false };
  }
  const gaveUp = mode === "cancel" || mode === "failed";
  if (out === "failed" || ((out === "waiting" || out === "unknown") && gaveUp)) {
    const note = out === "failed" ? `spg:${answer!.status.toLowerCase()}${answer!.status === "PAID" ? ` ${answer!.amount}` : ""}` : `${SPG_BROWSER_NOTE}${mode}`;
    await sdb.admissionPayment.updateMany({ where: { id: p.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "FAILED", note } });
    return { token, paid: false, waiting: false };
  }
  return { token, paid: false, waiting: true }; // not decided (or SPG couldn't be asked): stays PENDING
}

/** The parent cancelled or the gateway failed: the try is closed (a later valid notification still counts). */
export async function closeGatewayPayment(sdb: SchoolDb, tranId: string, why: string) {
  const p = await sdb.admissionPayment.findUnique({ where: { tranId }, select: { id: true, application: { select: { token: true } } } });
  if (!p) return null;
  await sdb.admissionPayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", note: why } });
  return p.application.token;
}
