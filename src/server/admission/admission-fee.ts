// The chosen children's admission fee online (T10.3). Always `sdb`.
//
//   1. The office switches it on for a class (after publishing): the class's one-time fees from
//      the fee setup — admission, session … (services/admission-fee.ts) — are what is asked.
//   2. On their copy the parent of a chosen child pays by bKash or SSLCommerz (the same gateways
//      as the application fee, payments.ts openGateway). The gateway's own API makes it VERIFIED;
//      then the application is "admission confirmed" (confirmedAt): no reminder, never taken off
//      for lateness. The fees as asked are kept with the payment (`lines`).
//   3. The office checks the papers and admits the child (one by one or all at once). Then the
//      fees become the student's invoices and the payment their receipt (settleAdmissionFee),
//      the same as one taken at the fee counter. Paying at the office instead works as before.
import "server-only";
import { dateOnly, toDhakaYmd, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import { FORM_FEE_TYPE } from "@/server/board/candidates";
import type { SchoolDb } from "@/server/db/school-db";
import { collectPayment } from "@/server/fees/payments";
import { admissionFeeLines, readFeeLines, type AdmissionFeeLine } from "@/server/services/admission-fee";
import { amountText } from "@/lib/money";
import { invoiceTitle, toPaisa } from "@/server/services/fees";
import { GATEWAY_MIN, type GatewayMethod } from "./pay-schema";
import { openGateway, type StartRefusal } from "./payments";
import type { Fetcher } from "./sslcommerz";

const GATEWAY_TRIES = 10;
const SKIP = [FORM_FEE_TYPE.nameEn];

/** The class's one-time fees for a group (null = without a group). */
async function feeFor(sdb: SchoolDb, sessionId: number, classId: number, groupId: number | null) {
  const rows = await sdb.feeStructure.findMany({
    where: { sessionId, classId },
    select: { feeTypeId: true, groupId: true, amount: true, feeType: { select: { nameBn: true, nameEn: true, frequency: true, isActive: true } } },
  });
  return admissionFeeLines(rows.map((r) => ({ ...r, amount: amountText(r.amount) })), groupId, SKIP);
}

/** What the office sees before switching it on: the fee without a group, and for each of the class's groups. */
export async function seatFeePreview(sdb: SchoolDb, seatId: number) {
  const seat = await sdb.admissionSeat.findUnique({ where: { id: seatId }, select: { classId: true, admitFeeOnline: true, circular: { select: { sessionId: true } }, class: { select: { hasGroups: true } } } });
  if (!seat) return null;
  const groups = seat.class.hasGroups ? await sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }) : [];
  const rows = [{ group: null as null | { nameBn: string; nameEn: string }, ...(await feeFor(sdb, seat.circular.sessionId, seat.classId, null)) }];
  for (const g of groups) rows.push({ group: g, ...(await feeFor(sdb, seat.circular.sessionId, seat.classId, g.id)) });
  return { on: seat.admitFeeOnline, rows: seat.class.hasGroups ? rows.slice(1) : rows };
}

export async function setAdmitFeeOnline(sdb: SchoolDb, schoolId: number, seatId: number, on: boolean, actorId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const seat = await sdb.admissionSeat.findUnique({ where: { id: seatId }, select: { admitFeeOnline: true, resultAt: true, class: { select: { nameEn: true } } } });
  if (!seat) return { ok: false, error: "notFound" };
  if (!seat.resultAt) return { ok: false, error: "notPublished" };
  if (seat.admitFeeOnline === on) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.admissionSeat.update({ where: { id: seatId }, data: { admitFeeOnline: on } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionSeat", entityId: seatId, before: { admitFeeOnline: seat.admitFeeOnline }, after: { class: seat.class.nameEn, admitFeeOnline: on } });
  });
  return { ok: true };
}

const appSelect = {
  id: true, appNo: true, status: true, phone: true, nameEn: true, address: true, groupId: true, studentId: true, admitBy: true, confirmedAt: true,
  seat: { select: { classId: true, resultAt: true, admitFeeOnline: true, circular: { select: { sessionId: true } } } },
  payments: { where: { purpose: "ADMISSION" }, orderBy: { id: "desc" }, select: { id: true, method: true, status: true, amount: true, trxId: true, receiptId: true, verifiedAt: true } },
} as const;

/** Where a chosen child's admission fee stands, for their copy and the office. */
export async function admissionFeeState(sdb: SchoolDb, applicationId: number, today: string) {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: appSelect });
  if (!a) return null;
  const paid = a.payments.find((p) => p.status === "VERIFIED") ?? null;
  const on = a.seat.admitFeeOnline && !!a.seat.resultAt;
  const fee = on || paid ? await feeFor(sdb, a.seat.circular.sessionId, a.seat.classId, a.groupId) : { lines: [] as AdmissionFeeLine[], total: "0.00" };
  const late = !!a.admitBy && ymdOf(a.admitBy) < today;
  const canPay = on && a.status === "SELECTED" && a.studentId === null && !a.confirmedAt && !paid && !late && toPaisa(fee.total) >= GATEWAY_MIN * 100;
  return { on, fee, paid: paid ? { ...paid, amount: amountText(paid.amount) } : null, confirmedAt: a.confirmedAt, canPay, late };
}
export type AdmissionFeeState = NonNullable<Awaited<ReturnType<typeof admissionFeeState>>>;

/** The parent's "Pay the admission fee": the gateway's page, or why not. */
export async function startAdmissionFeePayment(
  sdb: SchoolDb, schoolId: number, token: string, origin: string, contact: { email: string }, via: GatewayMethod, now = new Date(), fetcher?: Fetcher,
): Promise<{ ok: true; url: string } | { ok: false; error: StartRefusal }> {
  const a = await sdb.admissionApplication.findUnique({ where: { token }, select: appSelect });
  if (!a) return { ok: false, error: "notFound" };
  const st = await admissionFeeState(sdb, a.id, toDhakaYmd(now));
  if (!st) return { ok: false, error: "notFound" };
  if (st.late) return { ok: false, error: "late" };
  if (!st.canPay) return { ok: false, error: toPaisa(st.fee.total) > 0 && toPaisa(st.fee.total) < GATEWAY_MIN * 100 ? "small" : "notOwed" };
  if (a.payments.filter((p) => p.method === via).length >= GATEWAY_TRIES) return { ok: false, error: "tries" };
  return openGateway(sdb, schoolId, a, via, st.fee.total, `Admission fee ${a.appNo}`, origin, contact, { purpose: "ADMISSION", lines: st.fee.lines }, fetcher);
}

/**
 * After the child is admitted (studentId set): the fees paid online become the student's invoices
 * and the payment their receipt, once. Returns the receipt (Payment) id, or null when there was
 * nothing to settle; an error is noted on the payment for the office to make the receipt by hand.
 */
export async function settleAdmissionFee(sdb: SchoolDb, schoolId: number, applicationId: number, actorId: number, now = new Date()): Promise<{ ok: true; paymentId: number | null } | { ok: false; error: string }> {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: { id: true, appNo: true, studentId: true, seat: { select: { circular: { select: { sessionId: true, session: { select: { name: true } } } } } } } });
  if (!a?.studentId) return { ok: true, paymentId: null };
  const p = await sdb.admissionPayment.findFirst({ where: { applicationId, purpose: "ADMISSION", status: "VERIFIED", receiptId: null }, select: { id: true, method: true, amount: true, trxId: true, tranId: true, lines: true, verifiedAt: true } });
  if (!p) return { ok: true, paymentId: null };
  const lines = readFeeLines(p.lines);
  const session = a.seat.circular.session;
  const en = await sdb.enrollment.findFirst({ where: { studentId: a.studentId, sessionId: a.seat.circular.sessionId }, select: { id: true } });
  const note = async (why: string) => {
    await sdb.admissionPayment.update({ where: { id: p.id }, data: { note: `noReceipt:${why}` } });
    return { ok: false as const, error: why };
  };
  if (!lines?.length || !en) return note(!en ? "enrollment" : "lines");
  const paidOn = toDhakaYmd(p.verifiedAt ?? now);
  const today = toDhakaYmd(now);
  // the invoices, as the fees were asked (the fee setup may have changed since)
  const invoiceIds = await sdb.$transaction(async (tx) => {
    const ids: number[] = [];
    for (const l of lines) {
      const title = invoiceTitle(l.nameBn, { session: session.name });
      const inv = await tx.invoice.create({
        data: {
          schoolId, enrollmentId: en.id, sessionId: a.seat.circular.sessionId, feeTypeId: l.feeTypeId, title, dueDate: dateOnly(paidOn), totalAmount: l.amount,
          lines: { create: [{ type: "FEE", description: title, amount: l.amount }] },
        },
        select: { id: true },
      });
      ids.push(inv.id);
    }
    await audit(tx, { schoolId, userId: actorId, action: "BILL", entity: "Invoice", entityId: `admission ${a.appNo}`, after: { fees: lines.map((l) => `${l.nameEn} ${l.amount}`), from: "online admission fee" } });
    return ids;
  });
  const method = p.method === "SSLCOMMERZ" || p.method === "BKASH_PGW" || p.method === "SPG" ? p.method : null;
  if (!method) return note("method");
  const r = await collectPayment(sdb, schoolId, { enrollmentId: en.id, invoiceIds, amount: amountText(p.amount), method, trxId: p.trxId || p.tranId || "", paidOn: paidOn > today ? today : paidOn }, actorId, today, { online: true });
  if (!r.ok) return note(r.error);
  await sdb.$transaction(async (tx) => {
    await tx.admissionPayment.update({ where: { id: p.id }, data: { receiptId: r.paymentId, note: null } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionPayment", entityId: p.id, after: { app: a.appNo, receipt: r.receiptNo ?? r.paymentId } });
  });
  return { ok: true, paymentId: r.paymentId };
}
