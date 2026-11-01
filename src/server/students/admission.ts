// Admitting a student (US-3.1, 3.2): student + guardians + this session's enrollment
// (+ elective subjects) + Student ID, all in ONE transaction — if anything fails,
// nothing is saved and the Student ID number is given back.
// Always called with `sdb`; every id from the form is loaded through it first.
import "server-only";
import { Prisma } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { formatStudentCode, nextNumber, studentCounterKey } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { admissionWarnings, type AdmissionInput, type AdmissionWarning } from "./admission-schema";

export * from "./admission-schema";

export type AdmissionResult =
  | { ok: true; studentId: number; studentCode: string }
  | { ok: false; errors: Record<string, string>; warnings?: AdmissionWarning[] };

const fail = (field: string, code: string): AdmissionResult => ({ ok: false, errors: { [field]: code } });

// ── Things the form needs ─────────────────────────────────────────────

/** Everything the admission form needs to offer valid choices. */
export async function admissionOptions(sdb: SchoolDb) {
  const [sessions, classes, sections, groups, electives, rolls] = await Promise.all([
    sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } }),
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true, order: true, hasGroups: true } }),
    sdb.section.findMany({ where: { isActive: true }, orderBy: [{ shift: "asc" }, { version: "asc" }, { name: "asc" }], select: { id: true, classId: true, name: true, version: true, shift: true, groupId: true, capacity: true } }),
    sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
    // 4th-subject candidates per class/group (a two-paper subject is offered once, as its parent).
    sdb.classSubject.findMany({
      where: { type: "OPTIONAL", subject: { isActive: true } },
      orderBy: [{ sortOrder: "asc" }],
      select: { classId: true, groupId: true, subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOf: { select: { id: true, code: true, nameBn: true, nameEn: true } } } } },
    }),
    // Highest roll so far per session + section, to suggest the next one.
    sdb.enrollment.groupBy({ by: ["sessionId", "sectionId"], _max: { roll: true } }),
  ]);
  const choices = new Map<string, { classId: number; groupId: number | null; id: number; code: string; nameBn: string; nameEn: string }>();
  for (const e of electives) {
    const s = e.subject.paperOf ?? e.subject; // a paper → its two-paper parent
    choices.set(`${e.classId}:${e.groupId}:${s.id}`, { classId: e.classId, groupId: e.groupId, ...s });
  }
  return {
    sessions,
    classes,
    sections,
    groups,
    electives: [...choices.values()],
    maxRolls: Object.fromEntries(rolls.map((r) => [`${r.sessionId}:${r.sectionId}`, r._max.roll ?? 0])),
  };
}
export type AdmissionOptions = Awaited<ReturnType<typeof admissionOptions>>;

/** "Is this guardian already here?" — for linking brothers and sisters to the same guardian. */
export async function findGuardianByPhone(sdb: SchoolDb, phone: string) {
  // sdb adds "this school" to the filter; phone is unique within a school.
  const g = await sdb.guardian.findFirst({
    where: { phone },
    select: {
      id: true, name: true, nid: true, occupation: true,
      students: { where: { student: { status: "ACTIVE" } }, select: { relation: true, student: { select: { nameBn: true, nameEn: true, studentCode: true } } } },
    },
  });
  return g && { id: g.id, name: g.name, nid: g.nid, occupation: g.occupation, children: g.students.map((s) => ({ ...s.student, relation: s.relation })) };
}

// ── Plan limit ─────────────────────────────────────────────────────────

/** Active students vs the plan's limit (US-0.3). No running subscription → no limit to check here. */
export async function studentLimit(sdb: SchoolDb, now = new Date()) {
  const [sub, active] = await Promise.all([
    sdb.subscription.findFirst({
      where: { status: { not: "CANCELLED" }, startsAt: { lte: now } },
      orderBy: { endsAt: "desc" },
      select: { plan: { select: { name: true, maxStudents: true } } },
    }),
    sdb.student.count({ where: { status: "ACTIVE" } }),
  ]);
  return { active, max: sub?.plan.maxStudents ?? null, plan: sub?.plan.name ?? null };
}

// ── Admission ──────────────────────────────────────────────────────────

/**
 * @param acceptWarnings the user saw the warnings (odd age, birth-registration year) and said "admit anyway".
 */
export async function admitStudent(
  sdb: SchoolDb,
  schoolId: number,
  input: AdmissionInput,
  actorId: number,
  { acceptWarnings = false, now = new Date() } = {},
): Promise<AdmissionResult> {
  const { student, guardians, enrollment: en } = input;

  // Plan limit.
  const limit = await studentLimit(sdb, now);
  if (limit.max !== null && limit.active >= limit.max) return fail("form", `planLimit:${limit.max}`);

  // Session, section, class — all this school's (through sdb) and switched on.
  const [session, section] = await Promise.all([
    sdb.academicSession.findUnique({ where: { id: en.sessionId }, select: { id: true, type: true } }),
    sdb.section.findUnique({ where: { id: en.sectionId }, select: { id: true, isActive: true, groupId: true, capacity: true, class: { select: { id: true, isActive: true, level: true, order: true, hasGroups: true } } } }),
  ]);
  if (!session) return fail("enrollment.sessionId", "session");
  if (!section || !section.isActive || !section.class.isActive) return fail("enrollment.sectionId", "section");
  const cls = section.class;
  // Classes 11–12 belong to college sessions, Play–10 to school sessions.
  if ((cls.level === "HIGHER_SECONDARY") !== (session.type === "COLLEGE")) return fail("enrollment.sessionId", "sessionType");

  // Group: required where the class has groups; a group-section fixes it.
  let groupId = en.groupId;
  if (!cls.hasGroups) {
    if (groupId !== null) return fail("enrollment.groupId", "group");
  } else {
    groupId ??= section.groupId;
    if (groupId === null) return fail("enrollment.groupId", "groupRequired");
    if (section.groupId !== null && section.groupId !== groupId) return fail("enrollment.groupId", "groupNotSection");
    if (!(await sdb.group.findUnique({ where: { id: groupId }, select: { isActive: true } }))?.isActive) return fail("enrollment.groupId", "group");
  }

  // Electives: only this class's 4th-subject candidates for this group. A two-paper
  // subject (picked as its parent) is stored as its papers.
  const candidates = await sdb.classSubject.findMany({
    where: { classId: cls.id, type: "OPTIONAL", OR: [{ groupId: null }, { groupId }] },
    select: { subject: { select: { id: true, paperOfId: true } } },
  });
  const papersOf = new Map<number, number[]>();
  for (const c of candidates) {
    const key = c.subject.paperOfId ?? c.subject.id;
    papersOf.set(key, [...(papersOf.get(key) ?? []), c.subject.id]);
  }
  if (en.electiveSubjectIds.some((id) => !papersOf.has(id))) return fail("enrollment.electiveSubjectIds", "electiveNotOffered");
  const electiveRows = en.electiveSubjectIds.flatMap((id) => papersOf.get(id)!);

  // Roll free in this session + section; seats left; birth registration unique.
  const [rollTaken, seated, brnTaken] = await Promise.all([
    sdb.enrollment.count({ where: { sessionId: session.id, sectionId: section.id, roll: en.roll } }),
    section.capacity ? sdb.enrollment.count({ where: { sessionId: session.id, sectionId: section.id, status: "ACTIVE" } }) : Promise.resolve(0),
    student.birthRegNo ? sdb.student.findFirst({ where: { birthRegNo: student.birthRegNo }, select: { studentCode: true } }) : Promise.resolve(null),
  ]);
  if (rollTaken) return fail("enrollment.roll", "rollTaken");
  if (section.capacity && seated >= section.capacity) return fail("enrollment.sectionId", `sectionFull:${section.capacity}`);
  if (brnTaken) return fail("student.birthRegNo", `birthRegTaken:${brnTaken.studentCode}`);

  // Warnings: shown first; saved only once the user accepts them.
  const warnings = admissionWarnings(student, cls.order);
  if (warnings.length && !acceptWarnings) return { ok: false, errors: {}, warnings };

  // Existing guardians (same phone in this school) are linked, not duplicated.
  const existing = await sdb.guardian.findMany({ where: { phone: { in: guardians.map((g) => g.phone) } }, select: { id: true, phone: true, nid: true, occupation: true } });

  try {
    const created = await sdb.$transaction(
      async (tx) => {
        const year = Number(student.admissionDate.slice(0, 4));
        const studentCode = formatStudentCode(year, await nextNumber(tx, schoolId, studentCounterKey(year)));
        const s = await tx.student.create({
          data: {
            schoolId,
            studentCode,
            nameBn: student.nameBn,
            nameEn: student.nameEn,
            dateOfBirth: dateOnly(student.dateOfBirth),
            gender: student.gender,
            religion: student.religion,
            bloodGroup: student.bloodGroup,
            birthRegNo: student.birthRegNo,
            presentAddress: student.presentAddress,
            permanentAddress: student.permanentAddress,
            previousSchool: student.previousSchool,
            admissionDate: dateOnly(student.admissionDate),
          },
        });
        for (const g of guardians) {
          const old = existing.find((e) => e.phone === g.phone);
          // Keep what we know about an existing guardian; only fill in blanks.
          const guardian = old
            ? await tx.guardian.update({ where: { id: old.id }, data: { nid: old.nid ?? g.nid, occupation: old.occupation ?? g.occupation } })
            : await tx.guardian.create({ data: { schoolId, name: g.name, phone: g.phone, nid: g.nid, occupation: g.occupation } });
          await tx.studentGuardian.create({ data: { studentId: s.id, guardianId: guardian.id, relation: g.relation, isPrimary: g.isPrimary } });
        }
        const e = await tx.enrollment.create({
          data: { schoolId, studentId: s.id, sessionId: session.id, classId: cls.id, sectionId: section.id, groupId, roll: en.roll, optionalSubjectId: en.optionalSubjectId },
        });
        if (electiveRows.length) {
          await tx.enrollmentSubject.createMany({ data: electiveRows.map((subjectId) => ({ schoolId, enrollmentId: e.id, subjectId })) });
        }
        await tx.auditLog.create({
          data: {
            schoolId, userId: actorId, action: "ADMIT", entity: "Student", entityId: String(s.id),
            after: { studentCode, nameEn: student.nameEn, sessionId: session.id, sectionId: section.id, roll: en.roll, groupId, electives: en.electiveSubjectIds, fourth: en.optionalSubjectId, warningsAccepted: warnings },
          },
        });
        return { studentId: s.id, studentCode };
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
    return { ok: true, ...created };
  } catch (e) {
    // Someone took the same roll / birth registration a moment ago.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const target = String(e.meta?.target ?? "");
      if (target.includes("roll")) return fail("enrollment.roll", "rollTaken");
      if (target.includes("birthRegNo")) return fail("student.birthRegNo", "birthRegTaken:");
    }
    throw e;
  }
}

/** The latest admissions, for the students page until the full list (T2.5). */
export async function recentAdmissions(sdb: SchoolDb, take = 20) {
  const rows = await sdb.student.findMany({
    orderBy: { id: "desc" },
    take,
    select: {
      id: true, studentCode: true, nameBn: true, nameEn: true, admissionDate: true, status: true, photoUrl: true,
      enrollments: { orderBy: { id: "desc" }, take: 1, select: { roll: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } } } },
    },
  });
  return rows.map(({ enrollments, admissionDate, ...s }) => ({ ...s, admissionDate: ymdOf(admissionDate), now: enrollments[0] ?? null }));
}
