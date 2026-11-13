// Mobile scanner (phones as wireless barcode scanners for one computer). Three sides:
//   the computer  startPairing / endPairing / removePhone (server actions, logged-in staff)
//                 pairingUpdates (read by /api/scan/stream for the live feed)
//   the phone     joinPairing / phoneSend (public API, the secret in the QR / the phone's key)
// Secrets: the QR's token and each phone's key are random 32 bytes; only their sha256 is stored.
// The token and key are looked up with plain `db` (they are the proof, like a webhook token);
// everything about the school after that goes through `forSchool(pairing.schoolId)`.
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { paymentIdFromCode } from "@/server/fees/receipt-verify";
import { cleanCode, MAX_PHONES, MAX_SCANS_PER_MINUTE, PAIRING_HOURS, readScan, SAME_CODE_MS, type ScanMessage } from "./scan-rules";

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const isSecret = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);

// ── The computer ────────────────────────────────────────────────────────

/** A new QR for this user's computer. Old rows (ended a day ago) are cleared on the way. */
export async function startPairing(sdb: SchoolDb, schoolId: number, userId: number, now = new Date()) {
  await db.scanPairing.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 24 * 3600_000) } } });
  await db.scanEvent.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 3600_000) } } });
  const token = secret();
  const expiresAt = new Date(now.getTime() + PAIRING_HOURS * 3600_000);
  const p = await sdb.$transaction(async (tx) => {
    const row = await tx.scanPairing.create({ data: { schoolId, userId, tokenHash: hash(token), expiresAt } });
    await audit(tx, { schoolId, userId, action: "CREATE", entity: "ScanPairing", entityId: row.id, after: { expiresAt: expiresAt.toISOString() } });
    return row;
  });
  return { id: p.id, token, expiresAt };
}

/** The user's own, still working pairing (null otherwise). */
async function ownPairing(sdb: SchoolDb, pairingId: number, userId: number, now = new Date()) {
  const p = await sdb.scanPairing.findFirst({ where: { id: pairingId, userId }, select: { id: true, schoolId: true, expiresAt: true, endedAt: true } });
  return p && !p.endedAt && p.expiresAt > now ? p : null;
}

export async function endPairing(sdb: SchoolDb, pairingId: number, userId: number, now = new Date()) {
  const p = await ownPairing(sdb, pairingId, userId, now);
  if (!p) return false;
  await sdb.$transaction(async (tx) => {
    await tx.scanPairing.update({ where: { id: p.id }, data: { endedAt: now } });
    await audit(tx, { schoolId: p.schoolId, userId, action: "END", entity: "ScanPairing", entityId: p.id, after: { endedAt: now.toISOString() } });
  });
  return true;
}

export async function removePhone(sdb: SchoolDb, pairingId: number, phoneId: number, userId: number, now = new Date()) {
  const p = await ownPairing(sdb, pairingId, userId, now);
  if (!p) return false;
  const phone = await sdb.scanPhone.findFirst({ where: { id: phoneId, pairingId: p.id, removedAt: null }, select: { id: true, name: true } });
  if (!phone) return false;
  await sdb.$transaction(async (tx) => {
    await tx.scanPhone.update({ where: { id: phone.id }, data: { removedAt: now } });
    await audit(tx, { schoolId: p.schoolId, userId, action: "REMOVE", entity: "ScanPhone", entityId: phone.id, before: { name: phone.name } });
  });
  return true;
}

/** A phone counts as connected when it was heard from this recently (it pings every 20 s). */
export const PHONE_ONLINE_MS = 60_000;

/**
 * What's new for the computer: scans after `afterId` (oldest first, each resolved to a student the
 * user may open) and the phones. null = not this user's pairing, or it has ended.
 * @param canOpen whether this user may open a student (a teacher only their own sections)
 */
export async function pairingUpdates(
  sdb: SchoolDb, pairingId: number, userId: number, afterId: number, canOpen: (studentId: number) => Promise<boolean>, now = new Date(), canFees = false,
) {
  const p = await ownPairing(sdb, pairingId, userId, now);
  if (!p) return null;
  const [events, phones] = await Promise.all([
    sdb.scanEvent.findMany({ where: { pairingId: p.id, id: { gt: afterId } }, orderBy: { id: "asc" }, take: 50, select: { id: true, code: true, createdAt: true, phone: { select: { name: true } } } }),
    sdb.scanPhone.findMany({ where: { pairingId: p.id, removedAt: null }, orderBy: { id: "asc" }, select: { id: true, name: true, lastSeenAt: true } }),
  ]);
  const scans: ScanMessage[] = [];
  for (const e of events) {
    const receipt = canFees ? await receiptFor(sdb, p.schoolId, e.code) : null;
    scans.push({ id: e.id, code: e.code, phone: e.phone.name, at: e.createdAt.toISOString(), student: receipt ? null : await studentFor(sdb, e.code, canOpen), receipt });
  }
  return {
    scans,
    phones: phones.map((x) => ({ id: x.id, name: x.name, online: now.getTime() - x.lastSeenAt.getTime() < PHONE_ONLINE_MS })),
    expiresAt: p.expiresAt.toISOString(),
  };
}

/** The receipt a scanned text points to in this school: its barcode (number) or its QR (check page). */
export async function receiptFor(sdb: SchoolDb, schoolId: number, code: string) {
  const t = readScan(code);
  let where: { receiptNo: string } | { id: number } | null = null;
  if (t.kind === "receiptNo") where = { receiptNo: t.receiptNo };
  else if (t.kind === "receiptCheck") {
    const id = paymentIdFromCode(schoolId, t.code); // another school's (or a forged) code finds nothing
    if (id) where = { id };
  }
  if (!where) return null;
  const p = await sdb.payment.findFirst({ where, select: { id: true, receiptNo: true, enrollment: { select: { student: { select: { nameBn: true, nameEn: true } } } } } });
  return p ? { id: p.id, receiptNo: p.receiptNo, name: p.enrollment.student.nameBn || p.enrollment.student.nameEn } : null;
}

/** The student a scanned text points to in this school, if the user may open them. */
export async function studentFor(sdb: SchoolDb, code: string, canOpen: (studentId: number) => Promise<boolean>) {
  const t = readScan(code);
  if (t.kind !== "studentCode" && t.kind !== "studentId") return null;
  const s = await sdb.student.findFirst({
    where: t.kind === "studentCode" ? { studentCode: t.code } : { id: t.id },
    select: { id: true, studentCode: true, nameBn: true, nameEn: true },
  });
  if (!s || !(await canOpen(s.id))) return null;
  return { id: s.id, code: s.studentCode, name: s.nameBn || s.nameEn };
}

// ── The phone ───────────────────────────────────────────────────────────

type PairingOk = { id: number; schoolId: number; userId: number };

async function pairingByToken(token: unknown, now: Date): Promise<PairingOk | null> {
  if (!isSecret(token)) return null;
  const p = await db.scanPairing.findUnique({ where: { tokenHash: hash(token) }, select: { id: true, schoolId: true, userId: true, expiresAt: true, endedAt: true } });
  return p && !p.endedAt && p.expiresAt > now ? p : null;
}

/** For the phone's page: is the QR still good, and whose school is it. */
export async function pairingForPhone(token: unknown, now = new Date()) {
  const p = await pairingByToken(token, now);
  if (!p) return null;
  const school = await forSchool(p.schoolId).school.findFirst({ select: { nameBn: true, nameEn: true, status: true } });
  return school && school.status === "ACTIVE" ? { school } : null;
}

export type JoinResult = { ok: true; key: string; name: string } | { ok: false; error: "expired" | "full" };

/** A phone opened the QR: it gets its own key (kept in its browser). */
export async function joinPairing(token: unknown, name: string, now = new Date()): Promise<JoinResult> {
  const p = await pairingByToken(token, now);
  if (!p) return { ok: false, error: "expired" };
  const sdb = forSchool(p.schoolId);
  if ((await sdb.scanPhone.count({ where: { pairingId: p.id, removedAt: null } })) >= MAX_PHONES) return { ok: false, error: "full" };
  const key = secret();
  await sdb.$transaction(async (tx) => {
    const phone = await tx.scanPhone.create({ data: { schoolId: p.schoolId, pairingId: p.id, keyHash: hash(key), name, lastSeenAt: now } });
    await audit(tx, { schoolId: p.schoolId, userId: p.userId, action: "JOIN", entity: "ScanPhone", entityId: phone.id, after: { name } });
  });
  return { ok: true, key, name };
}

export type SendResult = { ok: true; repeated?: boolean } | { ok: false; error: "gone" | "code" | "tooMany" };

/** A phone's scan (or, without a code, its "still here"). */
export async function phoneSend(key: unknown, rawCode: unknown, now = new Date()): Promise<SendResult> {
  if (!isSecret(key)) return { ok: false, error: "gone" };
  const phone = await db.scanPhone.findUnique({
    where: { keyHash: hash(key) },
    select: { id: true, schoolId: true, pairingId: true, removedAt: true, pairing: { select: { expiresAt: true, endedAt: true } } },
  });
  if (!phone || phone.removedAt || phone.pairing.endedAt || phone.pairing.expiresAt <= now) return { ok: false, error: "gone" };
  const sdb = forSchool(phone.schoolId);
  await sdb.scanPhone.update({ where: { id: phone.id }, data: { lastSeenAt: now } });
  if (rawCode === undefined || rawCode === null) return { ok: true };
  const code = cleanCode(rawCode);
  if (!code) return { ok: false, error: "code" };
  const recent = await sdb.scanEvent.findMany({ where: { phoneId: phone.id, createdAt: { gte: new Date(now.getTime() - 60_000) } }, orderBy: { id: "desc" }, select: { code: true, createdAt: true } });
  if (recent.length >= MAX_SCANS_PER_MINUTE) return { ok: false, error: "tooMany" };
  if (recent[0] && recent[0].code === code && now.getTime() - recent[0].createdAt.getTime() < SAME_CODE_MS) return { ok: true, repeated: true };
  await sdb.scanEvent.create({ data: { schoolId: phone.schoolId, pairingId: phone.pairingId, phoneId: phone.id, code, createdAt: now } });
  return { ok: true };
}
