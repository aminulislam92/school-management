// Editing a student (US-3.4): their own details, and this year's section / roll /
// group / electives (a mistake at admission). Moving to another class is promotion
// or transfer, not an edit, so the class and session stay as they are.
// Every save writes one audit entry with only the fields that changed.
import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import { changedFields } from "@/server/services/audit-diff";
import type { SchoolDb } from "@/server/db/school-db";
import { admissionFromForm, admissionWarnings, EnrollmentInput, StudentInput, type AdmissionWarning } from "./admission-schema";
import { checkEnrollment } from "./enrollment-check";

export const StudentEditInput = z.object({
  enrollmentId: z.coerce.number().int().positive(),
  student: StudentInput,
  enrollment: EnrollmentInput,
});
export type StudentEditInput = z.infer<typeof StudentEditInput>;

export function parseEditForm(f: FormData) {
  const { student, enrollment } = admissionFromForm(f);
  return StudentEditInput.safeParse({ enrollmentId: f.get("enrollmentId"), student, enrollment });
}

/** The enrollment that an edit changes: the current session's, else the newest. */
async function loadForEdit(sdb: SchoolDb, id: number) {
  const s = await sdb.student.findUnique({
    where: { id },
    include: {
      enrollments: {
        orderBy: [{ session: { isCurrent: "desc" } }, { session: { startDate: "desc" } }, { id: "desc" }],
        take: 1,
        include: {
          section: { select: { name: true } },
          group: { select: { nameEn: true } },
          optionalSubject: { select: { code: true } },
          electives: { select: { subject: { select: { id: true, code: true, paperOf: { select: { id: true, code: true } } } } } },
        },
      },
    },
  });
  if (!s) return null;
  const { enrollments, ...student } = s;
  return { student, enrollment: enrollments[0] ?? null };
}

/** Electives as the form shows them: a two-paper subject once, as its parent. */
function parentElectives(rows: { subject: { id: number; code: string; paperOf: { id: number; code: string } | null } }[]) {
  const m = new Map<number, string>();
  for (const r of rows) {
    const p = r.subject.paperOf ?? r.subject;
    m.set(p.id, p.code);
  }
  return m;
}

const sorted = (xs: string[]) => [...xs].sort();

/** Everything the edit form starts with. null when there is no such student. */
export async function getStudentForEdit(sdb: SchoolDb, id: number) {
  const found = await loadForEdit(sdb, id);
  if (!found) return null;
  const { student: s, enrollment: e } = found;
  const same = !!s.presentAddress && s.presentAddress === s.permanentAddress;
  const values: Record<string, string | string[]> = {
    "student.nameBn": s.nameBn,
    "student.nameEn": s.nameEn,
    "student.dateOfBirth": ymdOf(s.dateOfBirth),
    "student.gender": s.gender,
    "student.religion": s.religion,
    "student.bloodGroup": s.bloodGroup ?? "",
    "student.birthRegNo": s.birthRegNo ?? "",
    "student.admissionDate": ymdOf(s.admissionDate),
    "student.previousSchool": s.previousSchool ?? "",
    "student.presentAddress": s.presentAddress ?? "",
    "student.permanentAddress": same ? "" : (s.permanentAddress ?? ""),
    "student.sameAddress": same ? "on" : "",
  };
  if (e) {
    Object.assign(values, {
      "enrollment.sessionId": String(e.sessionId),
      "enrollment.sectionId": String(e.sectionId),
      "enrollment.roll": String(e.roll),
      "enrollment.groupId": e.groupId ? String(e.groupId) : "",
      "enrollment.electiveSubjectIds": [...parentElectives(e.electives).keys()].map(String),
      "enrollment.optionalSubjectId": e.optionalSubjectId ? String(e.optionalSubjectId) : "",
    });
  }
  return {
    id: s.id,
    studentCode: s.studentCode,
    nameBn: s.nameBn,
    nameEn: s.nameEn,
    enrollment: e && { id: e.id, sessionId: e.sessionId, classId: e.classId, sectionId: e.sectionId },
    values,
  };
}

export type EditResult =
  | { ok: true; changed: boolean }
  | { ok: false; errors: Record<string, string>; warnings?: AdmissionWarning[] };

const fail = (field: string, code: string): EditResult => ({ ok: false, errors: { [field]: code } });

export async function updateStudent(
  sdb: SchoolDb,
  schoolId: number,
  studentId: number,
  input: StudentEditInput,
  actorId: number,
  { acceptWarnings = false } = {},
): Promise<EditResult> {
  const found = await loadForEdit(sdb, studentId);
  if (!found) return fail("form", "notFound");
  const { student: old, enrollment: e } = found;
  // The form was opened for another enrollment (e.g. promoted meanwhile): start again.
  if (!e || e.id !== input.enrollmentId) return fail("form", "stale");
  const { student, enrollment: en } = input;
  if (en.sessionId !== e.sessionId) return fail("enrollment.sessionId", "session");

  const check = await checkEnrollment(sdb, en, { exceptEnrollmentId: e.id, keepSectionId: e.sectionId });
  if (!check.ok) return fail(check.field, check.code);
  if (check.cls.id !== e.classId) return fail("enrollment.sectionId", "otherClass");

  if (student.birthRegNo) {
    const taken = await sdb.student.findFirst({ where: { birthRegNo: student.birthRegNo, id: { not: studentId } }, select: { studentCode: true } });
    if (taken) return fail("student.birthRegNo", `birthRegTaken:${taken.studentCode}`);
  }

  // Warnings only when the fields they are about change (an old, accepted oddity doesn't nag on every edit).
  const datesChanged =
    student.dateOfBirth !== ymdOf(old.dateOfBirth) || student.admissionDate !== ymdOf(old.admissionDate) || student.birthRegNo !== old.birthRegNo;
  const warnings = datesChanged ? admissionWarnings(student, check.cls.order) : [];
  if (warnings.length && !acceptWarnings) return { ok: false, errors: {}, warnings };

  // Readable before/after for the log: names and subject codes, not ids.
  const [newGroup, newSubjects] = await Promise.all([
    check.groupId ? sdb.group.findUnique({ where: { id: check.groupId }, select: { nameEn: true } }) : null,
    sdb.subject.findMany({ where: { id: { in: en.electiveSubjectIds } }, select: { id: true, code: true } }),
  ]);
  const oldElectives = parentElectives(e.electives);
  const codeOf = new Map(newSubjects.map((x) => [x.id, x.code]));
  const before = {
    nameBn: old.nameBn, nameEn: old.nameEn, dateOfBirth: old.dateOfBirth, gender: old.gender, religion: old.religion,
    bloodGroup: old.bloodGroup, birthRegNo: old.birthRegNo, admissionDate: old.admissionDate, previousSchool: old.previousSchool,
    presentAddress: old.presentAddress, permanentAddress: old.permanentAddress,
    section: e.section.name, roll: e.roll, group: e.group?.nameEn ?? null,
    electives: sorted([...oldElectives.values()]), fourth: e.optionalSubject?.code ?? null,
  };
  const after = {
    nameBn: student.nameBn, nameEn: student.nameEn, dateOfBirth: student.dateOfBirth, gender: student.gender, religion: student.religion,
    bloodGroup: student.bloodGroup, birthRegNo: student.birthRegNo, admissionDate: student.admissionDate, previousSchool: student.previousSchool,
    presentAddress: student.presentAddress, permanentAddress: student.permanentAddress,
    section: check.section.name, roll: en.roll, group: newGroup?.nameEn ?? null,
    electives: sorted(en.electiveSubjectIds.map((id) => codeOf.get(id) ?? String(id))), fourth: en.optionalSubjectId ? (codeOf.get(en.optionalSubjectId) ?? null) : null,
  };
  const diff = changedFields(before, after);
  if (!diff) return { ok: true, changed: false };
  const electivesChanged = "electives" in diff.after;

  try {
    await sdb.$transaction(async (tx) => {
      await tx.student.update({
        where: { id: studentId },
        data: {
          nameBn: student.nameBn,
          nameEn: student.nameEn,
          dateOfBirth: dateOnly(student.dateOfBirth),
          gender: student.gender,
          religion: student.religion,
          bloodGroup: student.bloodGroup,
          birthRegNo: student.birthRegNo,
          admissionDate: dateOnly(student.admissionDate),
          previousSchool: student.previousSchool,
          presentAddress: student.presentAddress,
          permanentAddress: student.permanentAddress,
        },
      });
      await tx.enrollment.update({
        where: { id: e.id },
        data: { sectionId: check.section.id, groupId: check.groupId, roll: en.roll, optionalSubjectId: en.optionalSubjectId },
      });
      if (electivesChanged) {
        await tx.enrollmentSubject.deleteMany({ where: { enrollmentId: e.id } });
        if (check.electiveRows.length) {
          await tx.enrollmentSubject.createMany({ data: check.electiveRows.map((subjectId) => ({ schoolId, enrollmentId: e.id, subjectId })) });
        }
      }
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Student", entityId: studentId, before, after });
    });
  } catch (err) {
    // Someone took the same roll / birth registration a moment ago.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const target = String(err.meta?.target ?? "");
      if (target.includes("roll")) return fail("enrollment.roll", "rollTaken");
      if (target.includes("birthRegNo")) return fail("student.birthRegNo", "birthRegTaken:");
    }
    throw err;
  }
  return { ok: true, changed: true };
}

/** The change history shown on the profile: newest first. */
export async function studentHistory(sdb: SchoolDb, studentId: number, take = 50) {
  const rows = await sdb.auditLog.findMany({
    where: { entity: "Student", entityId: String(studentId) },
    orderBy: { id: "desc" },
    take,
    select: { id: true, action: true, before: true, after: true, createdAt: true, userId: true },
  });
  // Who: staff name, else e-mail. Users are loaded through sdb (this school's only).
  const userIds = [...new Set(rows.map((r) => r.userId).filter((x): x is number => x !== null))];
  const users = await sdb.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, email: true, username: true, staff: { select: { nameBn: true, nameEn: true } } },
  });
  const who = new Map(users.map((u) => [u.id, { nameBn: u.staff?.nameBn ?? u.staff?.nameEn ?? u.email ?? u.username ?? "", nameEn: u.staff?.nameEn ?? u.email ?? u.username ?? "" }]));
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    at: r.createdAt,
    by: r.userId ? (who.get(r.userId) ?? null) : null,
    before: (r.before ?? {}) as Record<string, unknown>,
    after: (r.after ?? {}) as Record<string, unknown>,
  }));
}
