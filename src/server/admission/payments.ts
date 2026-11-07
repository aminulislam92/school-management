// The application fee and the school's decision (T6.10). Always `sdb`.
//
// A parent pays in one of three ways, and each ends the same: a VERIFIED payment of the seat's
// fee, and the application moves SUBMITTED → PAID ("accepted").
//   Send Money   bKash / Nagad / Rocket to the school's number, then the TrxID and the sender's
//                number on the parent's copy; PENDING until the office finds it in its wallet.
//   Gateway      the school's own SSLCommerz store; VERIFIED only after the Order Validation
//                API says the money is there (the browser's word is never enough).
//   Cash         paid at the office; the office records it.
// A free seat (fee 0) is accepted by the office. The office can reject an application (with a
// reason the parent sees) and open it again. Every change is in the AuditLog.
import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma, type AdmissionPayMethod } from "@prisma/client";
import { audit } from "@/server/audit";
import { open as openSecret, seal } from "@/server/crypto/secret-box";
import type { SchoolDb } from "@/server/db/school-db";
import { GATEWAY_MIN, gatewayPaid, MANUAL_METHODS, MAX_PAY_TRIES, type ManualMethod, type ManualPayInput, type PaySettingsInput } from "./pay-schema";
import { startSession, validatePayment, type Fetcher } from "./sslcommerz";

// ── The school's settings ──────────────────────────────────────────────

export async function paySettings(sdb: SchoolDb) {
  const s = await sdb.admissionPaySetting.findFirst();
  if (!s) return null;
  const { sslStorePass, ...rest } = s;
  return { ...rest, hasPass: !!sslStorePass };
}
export type PaySettings = NonNullable<Awaited<ReturnType<typeof paySettings>>>;

/** The wallets this school takes, with their numbers. */
export const offeredWallets = (s: Pick<PaySettings, "bkashNumber" | "bkashKind" | "nagadNumber" | "nagadKind" | "rocketNumber" | "rocketKind"> | null) =>
  MANUAL_METHODS.flatMap((m) => {
    const key = m.toLowerCase() as "bkash" | "nagad" | "rocket";
    const number = s?.[`${key}Number`];
    return number ? [{ method: m as ManualMethod, number, kind: s?.[`${key}Kind`] ?? "PERSONAL" }] : [];
  });
export const gatewayReady = (s: Pick<PaySettings, "sslEnabled" | "sslStoreId" | "hasPass"> | null) => !!(s?.sslEnabled && s.sslStoreId && s.hasPass);

export async function savePaySettings(sdb: SchoolDb, schoolId: number, input: PaySettingsInput, actorId: number) {
  const before = await sdb.admissionPaySetting.findFirst();
  const { sslStorePass, ...data } = input;
  const row = { ...data, ...(sslStorePass ? { sslStorePass: seal(sslStorePass) } : {}) };
  const shown = (x: Partial<PaySettingsInput> | null) => x ? { bkash: x.bkashNumber, nagad: x.nagadNumber, rocket: x.rocketNumber, gateway: x.sslEnabled, store: x.sslStoreId, sandbox: x.sslSandbox } : undefined;
  await sdb.$transaction(async (tx) => {
    if (before) await tx.admissionPaySetting.update({ where: { id: before.id }, data: row });
    else await tx.admissionPaySetting.create({ data: { schoolId, ...row } });
    await audit(tx, {
      schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "AdmissionPaySetting", entityId: schoolId,
      before: shown(before), after: { ...shown(input), ...(sslStorePass ? { password: "changed" } : {}) }, // never the password itself
    });
  });
}

// ── What a parent sees ─────────────────────────────────────────────────

const appSelect = { id: true, appNo: true, status: true, phone: true, nameEn: true, address: true, seat: { select: { fee: true } }, payments: { orderBy: { id: "desc" }, select: { id: true, method: true, status: true, amount: true, trxId: true, senderPhone: true, note: true, createdAt: true, verifiedAt: true } } } as const;

/** Where the fee stands for an application: what is owed, what is waiting, what may be tried. */
export function feeState<P extends { method: AdmissionPayMethod; status: string }>(a: { status: string; seat: { fee: { toString(): string } }; payments: P[] }) {
  const fee = a.seat.fee.toString();
  const free = Number(fee) === 0;
  const verified = a.payments.find((p) => p.status === "VERIFIED") ?? null;
  const pending = a.payments.find((p) => p.status === "PENDING" && p.method !== "SSLCOMMERZ") ?? null; // a gateway try left open isn't "waiting"
  const tries = a.payments.filter((p) => p.method !== "SSLCOMMERZ" && p.method !== "CASH").length;
  const canPay = a.status === "SUBMITTED" && !free && !verified && !pending;
  return { fee, free, verified, pending, tries, canPay, triesLeft: canPay && tries < MAX_PAY_TRIES };
}

/** The fee in one word, for lists and files: free, paid, waiting (a TrxID to check), due, or none (rejected / decided). */
export function feeWord<P extends { method: AdmissionPayMethod; status: string }>(a: { status: string; seat: { fee: { toString(): string } }; payments: P[] }) {
  const st = feeState(a);
  return st.free ? "free" : st.verified ? "paid" : st.pending ? "waiting" : a.status === "SUBMITTED" ? "due" : "none";
}

export async function applicationPayments(sdb: SchoolDb, token: string) {
  return sdb.admissionApplication.findUnique({ where: { token }, select: appSelect });
}

type Refusal = "notFound" | "notOwed" | "method" | "waiting" | "tries" | "trxUsed";

/** The TrxID of a Send Money, from the parent's copy. */
export async function submitManualPayment(sdb: SchoolDb, schoolId: number, token: string, input: ManualPayInput): Promise<{ ok: true } | { ok: false; error: Refusal }> {
  const a = await applicationPayments(sdb, token);
  if (!a) return { ok: false, error: "notFound" };
  const st = feeState(a);
  if (st.pending) return { ok: false, error: "waiting" };
  if (!st.canPay) return { ok: false, error: "notOwed" };
  if (!st.triesLeft) return { ok: false, error: "tries" };
  const settings = await paySettings(sdb);
  if (!offeredWallets(settings).some((w) => w.method === input.method)) return { ok: false, error: "method" };
  try {
    await sdb.admissionPayment.create({ data: { schoolId, applicationId: a.id, method: input.method, amount: st.fee, trxId: input.trxId, senderPhone: input.senderPhone } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, error: "trxUsed" };
    throw e;
  }
  return { ok: true };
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
  if (p.status !== "PENDING" || p.method === "SSLCOMMERZ") return { ok: false, error: "notPending" };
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
  if (p.status !== "PENDING" || p.method === "SSLCOMMERZ") return { ok: false, error: "notPending" };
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
    // a TrxID still waiting is set aside: the money came in cash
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

// ── The online gateway ─────────────────────────────────────────────────

async function store(sdb: SchoolDb) {
  const s = await sdb.admissionPaySetting.findFirst({ select: { sslEnabled: true, sslStoreId: true, sslStorePass: true, sslSandbox: true } });
  if (!s?.sslEnabled || !s.sslStoreId || !s.sslStorePass) return null;
  return { storeId: s.sslStoreId, storePass: openSecret(s.sslStorePass), sandbox: s.sslSandbox };
}

/**
 * Start paying online: a PENDING payment with our own id, and the gateway page to send the
 * parent to. `origin` is this school's site ("https://abc.yourapp.com"), where the gateway
 * sends the parent (and its notification) back.
 */
export async function startGatewayPayment(sdb: SchoolDb, schoolId: number, token: string, origin: string, contact: { email: string }, fetcher?: Fetcher): Promise<{ ok: true; url: string } | { ok: false; error: "notFound" | "notOwed" | "waiting" | "off" | "small" | "tries" | "gateway" }> {
  const a = await sdb.admissionApplication.findUnique({ where: { token }, select: appSelect });
  if (!a) return { ok: false, error: "notFound" };
  const st = feeState(a);
  if (st.pending) return { ok: false, error: "waiting" };
  if (!st.canPay) return { ok: false, error: "notOwed" };
  if (Number(st.fee) < GATEWAY_MIN) return { ok: false, error: "small" };
  if (a.payments.filter((p) => p.method === "SSLCOMMERZ").length >= 10) return { ok: false, error: "tries" };
  const s = await store(sdb);
  if (!s) return { ok: false, error: "off" };
  const tranId = `ADM${schoolId}T${randomBytes(9).toString("hex").toUpperCase()}`;
  const p = await sdb.admissionPayment.create({ data: { schoolId, applicationId: a.id, method: "SSLCOMMERZ", amount: st.fee, tranId } });
  const back = (r: string) => `${origin}/api/admission/sslcommerz/${r}`;
  const r = await startSession(s, {
    tranId, amount: Number(st.fee).toFixed(2), product: `Admission application fee ${a.appNo}`,
    urls: { success: back("success"), fail: back("fail"), cancel: back("cancel"), ipn: back("ipn") },
    customer: { name: a.nameEn, phone: a.phone, email: contact.email, address: a.address },
  }, fetcher);
  if (!r.ok) {
    await sdb.admissionPayment.update({ where: { id: p.id }, data: { status: "FAILED", note: r.reason } });
    return { ok: false, error: "gateway" };
  }
  return { ok: true, url: r.url };
}

/**
 * The gateway sent the parent back (or its notification came): ask the Order Validation API.
 * Only its answer makes the payment VERIFIED, and only for the amount we asked. Asking twice is
 * fine. Returns the application's token (to show the parent their copy).
 */
export async function finishGatewayPayment(sdb: SchoolDb, schoolId: number, tranId: string, valId: string | null, fetcher?: Fetcher, now = new Date()): Promise<{ token: string; paid: boolean } | null> {
  const p = await sdb.admissionPayment.findUnique({ where: { tranId }, select: { id: true, status: true, amount: true, application: { select: { id: true, token: true, appNo: true, status: true } } } });
  if (!p) return null;
  const token = p.application.token;
  if (p.status === "VERIFIED") return { token, paid: true };
  if (!valId) return { token, paid: false };
  const s = await store(sdb);
  if (!s) return { token, paid: false };
  const answer = await validatePayment(s, valId, fetcher);
  if (!answer) return { token, paid: false }; // couldn't ask: stays as it was, the notification may try again
  if (!gatewayPaid(answer, { tranId, amount: p.amount.toFixed(2) })) {
    await sdb.admissionPayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", valId, note: String(answer.status ?? "").slice(0, 100) } });
    return { token, paid: false };
  }
  await sdb.$transaction(async (tx) => {
    const n = await tx.admissionPayment.updateMany({ where: { id: p.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "VERIFIED", valId, trxId: String(answer.bank_tran_id ?? "").slice(0, 100) || null, verifiedAt: now, note: null } });
    if (n.count === 0) return; // the other callback got here first
    if (p.application.status === "SUBMITTED") await tx.admissionApplication.update({ where: { id: p.application.id }, data: { status: "PAID", decidedAt: now, decisionNote: null } });
    await audit(tx, { schoolId, userId: null, action: "UPDATE", entity: "AdmissionPayment", entityId: p.id, before: { status: p.status }, after: { status: "VERIFIED", app: p.application.appNo, method: "SSLCOMMERZ", amount: p.amount.toFixed(2), bank: String(answer.bank_tran_id ?? "") } });
  });
  return { token, paid: true };
}

/** The parent cancelled or the gateway failed: the try is closed (a later valid notification still counts). */
export async function closeGatewayPayment(sdb: SchoolDb, tranId: string, why: string) {
  const p = await sdb.admissionPayment.findUnique({ where: { tranId }, select: { id: true, application: { select: { token: true } } } });
  if (!p) return null;
  await sdb.admissionPayment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED", note: why } });
  return p.application.token;
}
