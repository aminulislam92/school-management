// Guardians (US-3.2): one person per phone number in a school, linked to each of
// their children. The PRIMARY guardian of a student gets the SMS and the portal OTP,
// so every student has exactly one.
// Always called with `sdb`: another school's guardian or student is simply not found.
import "server-only";
import { Prisma } from "@prisma/client";
import { normalizeBdPhone } from "@/lib/bangla";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { MAX_GUARDIANS } from "@/server/students/admission-schema";
import { GUARDIAN_PAGE_SIZE, type GuardianEditInput, type GuardianListQuery, type LinkGuardianInput } from "./guardian-schema";

export type GuardianResult = { ok: true } | { ok: false; errors: Record<string, string> };
const fail = (field: string, code: string): GuardianResult => ({ ok: false, errors: { [field]: code } });

const childSelect = {
  relation: true,
  relationLabel: true,
  isPrimary: true,
  student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true, status: true } },
} as const;

// ── List ───────────────────────────────────────────────────────────────

function guardianWhere(query: Pick<GuardianListQuery, "q">): Prisma.GuardianWhereInput {
  const phone = normalizeBdPhone(query.q);
  const where: Prisma.GuardianWhereInput = !query.q
    ? {}
    : phone
      ? { phone }
      : {
          OR: [
            { name: { contains: query.q } },
            { phone: { contains: query.q.replace(/\D/g, "") || query.q } },
            // A child's name or Student ID finds the parents too.
            { students: { some: { student: { OR: [{ nameBn: { contains: query.q } }, { nameEn: { contains: query.q } }, { studentCode: query.q }] } } } },
          ],
        };
  return where;
}

export async function listGuardians(sdb: SchoolDb, query: GuardianListQuery) {
  const where = guardianWhere(query);
  const total = await sdb.guardian.count({ where });
  const pages = Math.max(1, Math.ceil(total / GUARDIAN_PAGE_SIZE));
  const page = Math.min(query.page, pages);
  const rows = await sdb.guardian.findMany({
    where,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: (page - 1) * GUARDIAN_PAGE_SIZE,
    take: GUARDIAN_PAGE_SIZE,
    select: { id: true, name: true, phone: true, occupation: true, userId: true, students: { select: childSelect, orderBy: { student: { studentCode: "asc" } } } },
  });
  return { rows, total, page, pages };
}

/** The whole list for the Excel / PDF file (same search, same order), at most `max` people. */
export async function allGuardians(sdb: SchoolDb, query: Pick<GuardianListQuery, "q">, max: number) {
  const rows = await sdb.guardian.findMany({
    where: guardianWhere(query),
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: max + 1,
    select: { id: true, name: true, phone: true, occupation: true, userId: true, students: { select: childSelect, orderBy: { student: { studentCode: "asc" } } } },
  });
  return { rows: rows.slice(0, max), more: rows.length > max };
}

export function getGuardian(sdb: SchoolDb, id: number) {
  return sdb.guardian.findUnique({
    where: { id },
    select: { id: true, name: true, phone: true, nid: true, occupation: true, userId: true, students: { select: childSelect, orderBy: { student: { studentCode: "asc" } } } },
  });
}

// ── Edit the person ────────────────────────────────────────────────────

export async function updateGuardian(sdb: SchoolDb, schoolId: number, id: number, input: GuardianEditInput, actorId: number): Promise<GuardianResult & { changed?: boolean }> {
  const old = await sdb.guardian.findUnique({ where: { id }, select: { name: true, phone: true, nid: true, occupation: true, userId: true } });
  if (!old) return fail("form", "notFound");
  if (input.phone !== old.phone) {
    // One person per number: the same number twice would send one family's SMS to another.
    const taken = await sdb.guardian.findFirst({ where: { phone: input.phone, id: { not: id } }, select: { name: true } });
    if (taken) return fail("phone", `phoneTaken:${taken.name}`);
  }
  const after = { name: input.name, phone: input.phone, nid: input.nid, occupation: input.occupation };
  try {
    let changed = false;
    await sdb.$transaction(async (tx) => {
      changed = await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Guardian", entityId: id, before: { name: old.name, phone: old.phone, nid: old.nid, occupation: old.occupation }, after });
      if (!changed) return;
      await tx.guardian.update({ where: { id }, data: after });
      // Their portal login uses the phone number too.
      if (old.userId && input.phone !== old.phone) await tx.user.update({ where: { id: old.userId }, data: { phone: input.phone } });
    });
    return { ok: true, changed };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail("phone", "phoneTaken:");
    throw e;
  }
}

// ── A student's guardians ──────────────────────────────────────────────

const label = (g: { name: string; phone: string }) => `${g.name} (${g.phone})`;

/** Makes this guardian the one who gets SMS and the portal OTP for this student. */
export async function setPrimaryGuardian(sdb: SchoolDb, schoolId: number, studentId: number, guardianId: number, actorId: number): Promise<GuardianResult> {
  const links = await sdb.studentGuardian.findMany({ where: { studentId }, select: { guardianId: true, isPrimary: true, guardian: { select: { name: true, phone: true } } } });
  const next = links.find((l) => l.guardianId === guardianId);
  if (!next) return fail("form", "notLinked"); // also: another school's student has no links here
  const old = links.find((l) => l.isPrimary);
  if (old?.guardianId === guardianId) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.studentGuardian.updateMany({ where: { studentId, isPrimary: true }, data: { isPrimary: false } });
    await tx.studentGuardian.updateMany({ where: { studentId, guardianId }, data: { isPrimary: true } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Student", entityId: studentId, before: { primaryGuardian: old ? label(old.guardian) : null }, after: { primaryGuardian: label(next.guardian) } });
  });
  return { ok: true };
}

/** Adds a guardian to a student: the existing person with that phone, or a new one. */
export async function linkGuardian(sdb: SchoolDb, schoolId: number, studentId: number, input: LinkGuardianInput, actorId: number): Promise<GuardianResult> {
  const student = await sdb.student.findUnique({ where: { id: studentId }, select: { id: true, guardians: { select: { guardianId: true, relation: true, guardian: { select: { phone: true } } } } } });
  if (!student) return fail("form", "notFound");
  if (student.guardians.length >= MAX_GUARDIANS) return fail("form", "tooManyGuardians");
  if (student.guardians.some((g) => g.guardian.phone === input.phone)) return fail("phone", "alreadyLinked");
  if (input.relation !== "OTHER" && student.guardians.some((g) => g.relation === input.relation)) return fail("relation", "twoParents");

  const existing = await sdb.guardian.findFirst({ where: { phone: input.phone }, select: { id: true, name: true, nid: true, occupation: true } });
  await sdb.$transaction(async (tx) => {
    // Keep what we know about an existing guardian; only fill in blanks (same as admission).
    const g = existing
      ? await tx.guardian.update({ where: { id: existing.id }, data: { nid: existing.nid ?? input.nid, occupation: existing.occupation ?? input.occupation } })
      : await tx.guardian.create({ data: { schoolId, name: input.name, phone: input.phone, nid: input.nid, occupation: input.occupation } });
    await tx.studentGuardian.create({ data: { studentId, guardianId: g.id, relation: input.relation, relationLabel: input.relation === "OTHER" ? input.relationLabel : null, isPrimary: student.guardians.length === 0 } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Student", entityId: studentId, before: { guardianAdded: null }, after: { guardianAdded: label(g) } });
  });
  return { ok: true };
}

/** Takes a guardian off a student (the person stays, for their other children). */
export async function unlinkGuardian(sdb: SchoolDb, schoolId: number, studentId: number, guardianId: number, actorId: number): Promise<GuardianResult> {
  const links = await sdb.studentGuardian.findMany({ where: { studentId }, select: { guardianId: true, isPrimary: true, guardian: { select: { name: true, phone: true } } } });
  const link = links.find((l) => l.guardianId === guardianId);
  if (!link) return fail("form", "notLinked");
  if (link.isPrimary) return fail("form", "primaryCantRemove"); // make someone else primary first
  if (links.length === 1) return fail("form", "lastGuardian");
  await sdb.$transaction(async (tx) => {
    await tx.studentGuardian.deleteMany({ where: { studentId, guardianId } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Student", entityId: studentId, before: { guardianRemoved: null }, after: { guardianRemoved: label(link.guardian) } });
  });
  return { ok: true };
}
