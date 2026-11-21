// The certificate register (T13.1): give a certificate a number (per kind and year, safe when two
// offices print at once: the school counter), keep what it said, count its prints (the second
// and later are "duplicate"), cancel a wrong one with a reason (never deleted), list and search.
// Its public check (/verify/<code>, T13.2) uses a signed code like a receipt's: "<id>-<sig>".
// Always `sdb`; the person (student or staff) is loaded through it first.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { CertificateKind, Prisma } from "@prisma/client";
import { toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import { nextNumber } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { settingFor } from "./certificate-settings";
import { cancelReason, certificateCounterKey, formatCertificateNumber, type RegisterFilter, STAFF_KINDS } from "./certificate-schema";

const SIG_LEN = 12;
export const REGISTER_PAGE = 50;

export function certificateSig(schoolId: number, id: number, secret = process.env.AUTH_SECRET): string {
  if (!secret) throw new Error("AUTH_SECRET is missing. See .env.example.");
  return createHmac("sha256", secret).update(`certificate:${schoolId}:${id}`).digest("base64url").slice(0, SIG_LEN);
}
/** What the certificate's QR opens: /verify/<this>. */
export const certificateCode = (schoolId: number, id: number) => `${id}-${certificateSig(schoolId, id)}`;

/** The certificate id the code stands for, or null (wrong, or another school's). */
export function certificateIdFromCode(schoolId: number, code: string, secret = process.env.AUTH_SECRET): number | null {
  const m = /^([1-9]\d{0,9})-([A-Za-z0-9_-]{12})$/.exec(code);
  if (!m) return null;
  const id = Number(m[1]);
  const want = Buffer.from(certificateSig(schoolId, id, secret));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

export type IssueInput = {
  kind: CertificateKind;
  /** a student's certificate */ studentId?: number;
  /** a staff member's */ staffId?: number;
  /** whose, as printed */ name: string;
  /** everything printed (kept as it was) */ data: Prisma.InputJsonObject;
};
export type Issued = { ok: true; id: number; number: string; code: string } | { ok: false; error: "notFound" | "wrongPerson" };

/** The transaction client a certificate is written with (sdb.$transaction's `tx`). */
export type CertificateTx = { schoolCounter: SchoolDb["schoolCounter"]; certificate: SchoolDb["certificate"]; auditLog: SchoolDb["auditLog"]; certificateSetting: SchoolDb["certificateSetting"] };

/**
 * Write one inside a transaction the caller already holds (a TC writes its certificate together
 * with the student's leaving: both or neither). The caller has checked the person is this school's.
 */
export async function writeCertificate(tx: CertificateTx, schoolId: number, input: IssueInput, actorId: number, now = new Date()) {
  const forStaff = STAFF_KINDS.includes(input.kind);
  const year = Number(toDhakaYmd(now).slice(0, 4));
  const serial = await nextNumber(tx, schoolId, certificateCounterKey(input.kind, year));
  // the school's own prefix and sentences (T13.7); the sentences are kept with it for reprints
  const setting = await settingFor(tx, schoolId, input.kind);
  const number = formatCertificateNumber(setting.prefix, year, serial);
  const data = setting.texts ? { ...input.data, customText: setting.texts } : input.data;
  const c = await tx.certificate.create({
    data: {
      schoolId, kind: input.kind, year, serial, number, name: input.name.slice(0, 120), data, issuedAt: now, issuedById: actorId,
      studentId: forStaff ? null : input.studentId, staffId: forStaff ? input.staffId : null,
    },
    select: { id: true },
  });
  await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Certificate", entityId: c.id, after: { kind: input.kind, number, name: input.name } });
  return { id: c.id, number, code: certificateCode(schoolId, c.id) };
}

export async function issueCertificate(sdb: SchoolDb, schoolId: number, input: IssueInput, actorId: number, now = new Date()): Promise<Issued> {
  const forStaff = STAFF_KINDS.includes(input.kind);
  if (forStaff ? !input.staffId || input.studentId : !input.studentId || input.staffId) return { ok: false, error: "wrongPerson" };
  // this school's person only (sdb doesn't check ids inside a create)
  const found = forStaff
    ? await sdb.staff.findFirst({ where: { id: input.staffId }, select: { id: true } })
    : await sdb.student.findFirst({ where: { id: input.studentId }, select: { id: true } });
  if (!found) return { ok: false, error: "notFound" };
  return sdb.$transaction(async (tx) => ({ ok: true as const, ...(await writeCertificate(tx, schoolId, input, actorId, now)) }));
}

/** One more print (or the first): the second and later say "duplicate". Logged. Null: not this school's. */
export async function recordPrint(sdb: SchoolDb, schoolId: number, id: number, actorId: number, now = new Date()) {
  const c = await sdb.certificate.findFirst({ where: { id }, select: { id: true, number: true, printCount: true, status: true } });
  if (!c) return null;
  await sdb.$transaction(async (tx) => {
    await tx.certificate.updateMany({ where: { id }, data: { printCount: { increment: 1 }, lastPrintedAt: now } });
    await audit(tx, { schoolId, userId: actorId, action: "PRINT", entity: "Certificate", entityId: id, after: { number: c.number, print: c.printCount + 1 } });
  });
  return { duplicate: c.printCount > 0, cancelled: c.status === "CANCELLED" };
}

export async function cancelCertificate(sdb: SchoolDb, schoolId: number, id: number, rawReason: string, actorId: number, now = new Date()): Promise<{ ok: true } | { ok: false; error: "reason" | "notFound" | "cancelled" | "tc" }> {
  const reason = cancelReason(rawReason);
  if (!reason) return { ok: false, error: "reason" };
  const c = await sdb.certificate.findFirst({ where: { id }, select: { number: true, status: true, kind: true } });
  if (!c) return { ok: false, error: "notFound" };
  if (c.status === "CANCELLED") return { ok: false, error: "cancelled" };
  // a TC goes with the student's leaving: it is cancelled by taking the TC back (undoTc), never alone
  if (c.kind === "TC") return { ok: false, error: "tc" };
  await sdb.$transaction((tx) => markCancelled(tx, schoolId, { id, number: c.number }, reason, actorId, now));
  return { ok: true };
}

/** Cancel inside a transaction the caller holds (taking back a TC cancels its certificate). */
export async function markCancelled(tx: CertificateTx, schoolId: number, c: { id: number; number: string }, reason: string, actorId: number, now = new Date()) {
  await tx.certificate.updateMany({ where: { id: c.id, status: "ISSUED" }, data: { status: "CANCELLED", cancelledAt: now, cancelledById: actorId, cancelReason: reason } });
  await audit(tx, { schoolId, userId: actorId, action: "CANCEL", entity: "Certificate", entityId: c.id, before: { status: "ISSUED" }, after: { status: "CANCELLED", number: c.number, reason } });
}

const listSelect = {
  id: true, kind: true, number: true, name: true, status: true, issuedAt: true, printCount: true, cancelledAt: true, cancelReason: true, studentId: true, staffId: true,
  issuedBy: { select: { staff: { select: { nameBn: true, nameEn: true } }, email: true, phone: true } },
} as const;

const registerWhere = (f: RegisterFilter): Prisma.CertificateWhereInput => ({
  ...(f.kind ? { kind: f.kind } : {}),
  ...(f.year ? { year: f.year } : {}),
  ...(f.status ? { status: f.status } : {}),
  ...(f.q ? { OR: [{ number: { contains: f.q } }, { name: { contains: f.q } }] } : {}),
});

/** The register: newest first, a page at a time; searched by number or name. */
export async function listCertificates(sdb: SchoolDb, f: RegisterFilter) {
  const where = registerWhere(f);
  const [rows, total, years] = await Promise.all([
    sdb.certificate.findMany({ where, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], skip: (f.page - 1) * REGISTER_PAGE, take: REGISTER_PAGE, select: listSelect }),
    sdb.certificate.count({ where }),
    sdb.certificate.groupBy({ by: ["year"], orderBy: { year: "desc" } }),
  ]);
  return { rows, total, years: years.map((y) => y.year) };
}

export const REGISTER_FILE_MAX = 5000;
/** The same list for the Excel file (T13.8): all of it, up to REGISTER_FILE_MAX; `more` when cut. */
export async function allCertificates(sdb: SchoolDb, f: RegisterFilter) {
  const rows = await sdb.certificate.findMany({ where: registerWhere(f), orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: REGISTER_FILE_MAX + 1, select: listSelect });
  return { rows: rows.slice(0, REGISTER_FILE_MAX), more: rows.length > REGISTER_FILE_MAX };
}

/** One certificate for printing: what it said, and its public code. */
export async function getCertificate(sdb: SchoolDb, schoolId: number, id: number) {
  const c = await sdb.certificate.findFirst({ where: { id }, select: { ...listSelect, data: true, year: true, serial: true } });
  return c ? { ...c, code: certificateCode(schoolId, c.id) } : null;
}

/** The public check (T13.2): only the bare facts — never what else the certificate says. */
export async function verifyCertificate(sdb: SchoolDb, schoolId: number, code: string) {
  const id = certificateIdFromCode(schoolId, code);
  if (!id) return null;
  return sdb.certificate.findFirst({ where: { id }, select: { kind: true, number: true, name: true, status: true, issuedAt: true, cancelledAt: true } });
}
export type VerifiedCertificate = NonNullable<Awaited<ReturnType<typeof verifyCertificate>>>;
