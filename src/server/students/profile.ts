// One student's profile (/admin/students/[id]).
import "server-only";
import type { Role } from "@prisma/client";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { listSessions, studentScope } from "./list";
import { scopeWhere } from "./list-query";

/**
 * May this user open this student's profile?
 * Office roles: any student of the school. Teachers: only a student enrolled,
 * in a current session, in a class/section they are assigned to (same rule as the list).
 */
export async function canSeeStudent(sdb: SchoolDb, user: { id: number; roles: readonly Role[] }, studentId: number): Promise<boolean> {
  const { viewingIds } = await listSessions(sdb);
  const scope = await studentScope(sdb, user, viewingIds);
  if (scope.all) return true;
  const limit = scopeWhere(scope);
  const n = await sdb.enrollment.count({ where: { AND: [{ studentId, sessionId: { in: viewingIds } }, ...(limit ? [limit] : [])] } });
  return n > 0;
}

/** Everything the profile shows. null when there is no such student in this school. */
export async function getStudentProfile(sdb: SchoolDb, id: number) {
  const s = await sdb.student.findUnique({
    where: { id },
    include: {
      guardians: {
        orderBy: [{ isPrimary: "desc" }, { id: "asc" }],
        include: {
          guardian: {
            include: {
              // Brothers and sisters: other students with the same guardian.
              students: {
                where: { studentId: { not: id } },
                select: { student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true, status: true } } },
              },
            },
          },
        },
      },
      enrollments: {
        orderBy: [{ session: { startDate: "desc" } }, { id: "desc" }],
        include: {
          session: { select: { name: true, isCurrent: true } },
          class: { select: { nameBn: true, nameEn: true } },
          section: { select: { name: true } },
          group: { select: { nameBn: true, nameEn: true } },
          optionalSubject: { select: { nameBn: true, nameEn: true, code: true } },
          electives: { select: { subject: { select: { id: true, nameBn: true, nameEn: true, code: true } } }, orderBy: { subject: { code: "asc" } } },
        },
      },
    },
  });
  if (!s) return null;

  const siblings = new Map<number, { id: number; studentCode: string; nameBn: string; nameEn: string; status: string }>();
  for (const g of s.guardians) for (const o of g.guardian.students) siblings.set(o.student.id, o.student);

  return {
    id: s.id,
    studentCode: s.studentCode,
    nameBn: s.nameBn,
    nameEn: s.nameEn,
    status: s.status,
    photoUrl: s.photoUrl,
    dateOfBirth: ymdOf(s.dateOfBirth),
    admissionDate: ymdOf(s.admissionDate),
    gender: s.gender,
    religion: s.religion,
    bloodGroup: s.bloodGroup,
    birthRegNo: s.birthRegNo,
    presentAddress: s.presentAddress,
    permanentAddress: s.permanentAddress,
    previousSchool: s.previousSchool,
    fatherName: s.fatherName,
    motherName: s.motherName,
    father: { nameEn: s.fatherNameEn, nid: s.fatherNid, occupation: s.fatherOccupation, dead: s.fatherDead },
    mother: { nameEn: s.motherNameEn, nid: s.motherNid, occupation: s.motherOccupation, dead: s.motherDead },
    leftAt: s.leftAt,
    leftReason: s.leftReason,
    leftKind: s.leftKind,
    guardians: s.guardians.map((g) => ({
      id: g.guardian.id,
      relation: g.relation,
      relationLabel: g.relationLabel,
      isPrimary: g.isPrimary,
      name: g.guardian.name,
      phone: g.guardian.phone,
      nid: g.guardian.nid,
      occupation: g.guardian.occupation,
    })),
    siblings: [...siblings.values()].sort((a, b) => a.studentCode.localeCompare(b.studentCode)),
    enrollments: s.enrollments.map((e) => ({
      id: e.id,
      session: e.session.name,
      isCurrent: e.session.isCurrent,
      class: e.class,
      section: e.section.name,
      group: e.group,
      roll: e.roll,
      status: e.status,
      // The 4th subject is one of the electives; the rest count as compulsory.
      fourth: e.optionalSubject,
      electives: e.electives.map((x) => x.subject).filter((x) => x.id !== e.optionalSubjectId),
    })),
  };
}

export type StudentProfile = NonNullable<Awaited<ReturnType<typeof getStudentProfile>>>;
