// Admitting a student (US-3.1, 3.2): student + guardians + this session's enrollment
// (+ elective subjects) + Student ID, all in ONE transaction — if anything fails,
// nothing is saved and the Student ID number is given back.
// Always called with `sdb`; every id from the form is loaded through it first.
import "server-only";
import { neededFor } from "@/server/services/electives";
import { Prisma } from "@prisma/client";
import { dateOnly } from "@/lib/dates";
import { formatStudentCode, nextNumber, studentCounterKey } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { audit } from "@/server/audit";
import { admissionWarnings, type AdmissionInput, type AdmissionWarning } from "./admission-schema";
import { checkEnrollment, missingReligionSubject } from "./enrollment-check";
import { photoFromApplication } from "./photo";
import { studentPlaces } from "./places";

export * from "./admission-schema";

export type AdmissionResult =
  | { ok: true; studentId: number; studentCode: string }
  | { ok: false; errors: Record<string, string>; warnings?: AdmissionWarning[] };

const fail = (field: string, code: string): AdmissionResult => ({ ok: false, errors: { [field]: code } });

// ── Things the form needs ─────────────────────────────────────────────

/** Everything the admission form needs to offer valid choices. */
export async function admissionOptions(sdb: SchoolDb) {
  const [sessions, classes, sections, groups, electives, rolls, rules] = await Promise.all([
    sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } }),
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true, order: true, hasGroups: true } }),
    sdb.section.findMany({ where: { isActive: true }, orderBy: [{ shift: "asc" }, { version: "asc" }, { name: "asc" }], select: { id: true, classId: true, name: true, version: true, shift: true, groupId: true, capacity: true } }),
    sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
    // 4th-subject candidates per class/group (a two-paper subject is offered once, as its parent).
    sdb.classSubject.findMany({
      where: { type: "OPTIONAL", subject: { isActive: true } },
      orderBy: [{ sortOrder: "asc" }],
      select: { classId: true, groupId: true, fourthOnly: true, fourthNeedsId: true, subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOf: { select: { id: true, code: true, nameBn: true, nameEn: true } } } } },
    }),
    // Highest roll so far per session + section, to suggest the next one.
    sdb.enrollment.groupBy({ by: ["sessionId", "sectionId"], _max: { roll: true } }),
    // how many electives, and a 4th required (per class / group)
    sdb.electiveRule.findMany({ select: { classId: true, groupId: true, pick: true, fourthRequired: true } }),
  ]);
  // needs: the subject that must be a main one when this (4th-only) one is the 4th
  const choices = new Map<string, { classId: number; groupId: number | null; id: number; code: string; nameBn: string; nameEn: string; fourthOnly: boolean; needs: number | null }>();
  for (const e of electives) {
    const s = e.subject.paperOf ?? e.subject; // a paper → its two-paper parent
    choices.set(`${e.classId}:${e.groupId}:${s.id}`, { classId: e.classId, groupId: e.groupId, id: s.id, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, fourthOnly: e.fourthOnly, needs: e.fourthNeedsId });
  }
  // no subject named by the school: the board's rule (Agriculture/Home Science 4th → Biology main)
  const offered = [...choices.values()];
  for (const c of offered) {
    const alongside = offered.filter((x) => x.classId === c.classId && (x.groupId === null || c.groupId === null || x.groupId === c.groupId));
    c.needs = neededFor(c.needs, c.code, c.fourthOnly, alongside);
  }
  return {
    sessions,
    classes,
    sections,
    groups,
    electives: [...choices.values()],
    electiveRules: rules,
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

class ApplicationTaken extends Error {}

/**
 * @param acceptWarnings the user saw the warnings (odd age, birth-registration year) and said "admit anyway".
 * @param applicationId admitted from this online application (T6.11): it must still be SELECTED and
 *   not admitted; it becomes ADMITTED with the new student, in the same transaction.
 */
export async function admitStudent(
  sdb: SchoolDb,
  schoolId: number,
  input: AdmissionInput,
  actorId: number,
  {
    acceptWarnings = false, now = new Date(), applicationId = null as number | null,
    parents = null as { fatherName: string | null; motherName: string | null } | null, // a list upload: names without their own phone
  } = {},
): Promise<AdmissionResult> {
  const { student, guardians, enrollment: en } = input;

  // Plan limit.
  const limit = await studentLimit(sdb, now);
  if (limit.max !== null && limit.active >= limit.max) return fail("form", `planLimit:${limit.max}`);

  const check = await checkEnrollment(sdb, en);
  if (!check.ok) return fail(check.field, check.code);
  const { session, section, cls, groupId, electiveRows } = check;

  // The addresses: picked ones are checked to the union and written as the line.
  const places = studentPlaces(student);
  if (!places.ok) return fail(places.field, places.code);

  // Birth registration number: one student per number in a school.
  const brnTaken = student.birthRegNo ? await sdb.student.findFirst({ where: { birthRegNo: student.birthRegNo }, select: { studentCode: true } }) : null;
  if (brnTaken) return fail("student.birthRegNo", `birthRegTaken:${brnTaken.studentCode}`);

  // Warnings: shown first; saved only once the user accepts them.
  const warnings = admissionWarnings(student, cls.order);
  if (await missingReligionSubject(sdb, cls.id, groupId, student.religion)) warnings.push("noReligionSubject");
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
            ...places.data,
            previousSchool: student.previousSchool,
            admissionDate: dateOnly(student.admissionDate),
            // given, else the FATHER / MOTHER guardian's name: one place the marksheet reads
            fatherName: student.fatherName ?? parents?.fatherName ?? guardians.find((g) => g.relation === "FATHER")?.name ?? null,
            motherName: student.motherName ?? parents?.motherName ?? guardians.find((g) => g.relation === "MOTHER")?.name ?? null,
            fatherNameEn: student.fatherNameEn,
            motherNameEn: student.motherNameEn,
            fatherNid: student.fatherNid ?? guardians.find((g) => g.relation === "FATHER")?.nid ?? null,
            motherNid: student.motherNid ?? guardians.find((g) => g.relation === "MOTHER")?.nid ?? null,
            fatherOccupation: student.fatherOccupation ?? guardians.find((g) => g.relation === "FATHER")?.occupation ?? null,
            motherOccupation: student.motherOccupation ?? guardians.find((g) => g.relation === "MOTHER")?.occupation ?? null,
            fatherDead: student.fatherDead,
            motherDead: student.motherDead,
          },
        });
        for (const g of guardians) {
          const old = existing.find((e) => e.phone === g.phone);
          // Keep what we know about an existing guardian; only fill in blanks.
          const guardian = old
            ? await tx.guardian.update({ where: { id: old.id }, data: { nid: old.nid ?? g.nid, occupation: old.occupation ?? g.occupation } })
            : await tx.guardian.create({ data: { schoolId, name: g.name, phone: g.phone, nid: g.nid, occupation: g.occupation } });
          await tx.studentGuardian.create({ data: { studentId: s.id, guardianId: guardian.id, relation: g.relation, relationLabel: g.relation === "OTHER" ? g.relationLabel : null, isPrimary: g.isPrimary } });
        }
        const e = await tx.enrollment.create({
          data: { schoolId, studentId: s.id, sessionId: session.id, classId: cls.id, sectionId: section.id, groupId, roll: en.roll, optionalSubjectId: en.optionalSubjectId },
        });
        if (electiveRows.length) {
          await tx.enrollmentSubject.createMany({ data: electiveRows.map((subjectId) => ({ schoolId, enrollmentId: e.id, subjectId })) });
        }
        if (applicationId !== null) {
          // only once, only a chosen child (two clerks admitting the same application: one wins)
          const took = await tx.admissionApplication.updateMany({ where: { id: applicationId, schoolId, status: "SELECTED", studentId: null }, data: { status: "ADMITTED", studentId: s.id } });
          if (took.count !== 1) throw new ApplicationTaken();
        }
        await audit(tx, {
          schoolId, userId: actorId, action: "ADMIT", entity: "Student", entityId: s.id,
          after: { studentCode, nameEn: student.nameEn, ...(applicationId !== null ? { application: applicationId } : {}), sessionId: session.id, sectionId: section.id, roll: en.roll, groupId, electives: en.electiveSubjectIds, fourth: en.optionalSubjectId, warningsAccepted: warnings },
        });
        return { studentId: s.id, studentCode };
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
    // the photo the parent sent with the application becomes the student's (a copy: the application keeps its own)
    if (applicationId !== null) await photoFromApplication(sdb, schoolId, applicationId, created.studentId).catch(() => {});
    return { ok: true, ...created };
  } catch (e) {
    if (e instanceof ApplicationTaken) return fail("form", "applicationTaken");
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
