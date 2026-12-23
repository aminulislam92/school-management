// The student list (/admin/students): one row per enrollment in the chosen session(s).
// Filters and search rules are in ./list-query.ts; this file only talks to the database.
import "server-only";
import type { Prisma, Role } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { PAGE_SIZE, pageCount, scopeWhere, searchWhere, interpretSearch, seesAllStudents, teacherScope, type StudentListQuery, type StudentScope } from "./list-query";

/** The sessions the list shows: the chosen one, or the current one(s) (school + college). */
export async function listSessions(sdb: SchoolDb, sessionId?: number) {
  const sessions = await sdb.academicSession.findMany({
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
    select: { id: true, name: true, type: true, isCurrent: true },
  });
  const chosen = sessionId ? sessions.filter((s) => s.id === sessionId) : sessions.filter((s) => s.isCurrent);
  // No current session yet: fall back to the newest, so the list is never mysteriously empty.
  const viewing = chosen.length ? chosen : sessions.slice(0, 1);
  return { sessions, viewingIds: viewing.map((s) => s.id) };
}

/** Which students this user may see, from their assignments in these sessions. */
export async function studentScope(sdb: SchoolDb, user: { id: number; roles: readonly Role[] }, sessionIds: number[]): Promise<StudentScope> {
  if (seesAllStudents(user.roles)) return { all: true };
  const staff = await sdb.staff.findFirst({ where: { userId: user.id }, select: { id: true } });
  if (!staff || sessionIds.length === 0) return teacherScope(user.roles, { subjectClassIds: [], classTeacherSectionIds: [] });
  const [subjects, classTeacher] = await Promise.all([
    sdb.teacherSubjectAssignment.findMany({ where: { staffId: staff.id, sessionId: { in: sessionIds } }, select: { section: { select: { classId: true } } } }),
    sdb.classTeacherAssignment.findMany({ where: { staffId: staff.id, sessionId: { in: sessionIds } }, select: { sectionId: true } }),
  ]);
  return teacherScope(user.roles, {
    subjectClassIds: subjects.map((a) => a.section.classId),
    classTeacherSectionIds: classTeacher.map((a) => a.sectionId),
  });
}

/**
 * Classes, sections and groups for the filter boxes, limited to what the user may see.
 * Groups: only those that students of these sessions really are in, with the classes they are in
 * (so ৯ম শ্রেণি offers বিজ্ঞান / মানবিক and ৬ষ্ঠ শ্রেণি offers no group box at all).
 */
export async function listFilterOptions(sdb: SchoolDb, scope: StudentScope, sessionIds: number[] = []) {
  const sectionWhere: Prisma.SectionWhereInput = scope.all
    ? {}
    : { OR: [{ classId: { in: scope.classIds } }, { id: { in: scope.sectionIds } }] };
  const [sections, used] = await Promise.all([
    sdb.section.findMany({
      where: sectionWhere,
      orderBy: [{ class: { order: "asc" } }, { name: "asc" }],
      select: { id: true, name: true, classId: true, isActive: true, class: { select: { id: true, nameBn: true, nameEn: true, order: true } } },
    }),
    sessionIds.length
      ? sdb.enrollment.groupBy({ by: ["classId", "groupId"], where: { AND: [{ sessionId: { in: sessionIds }, groupId: { not: null } }, scopeWhere(scope) ?? {}] } })
      : Promise.resolve([]),
  ]);
  const classes = [...new Map(sections.map((s) => [s.class.id, s.class])).values()];
  const groupIds = [...new Set(used.map((u) => u.groupId!))];
  const groups = groupIds.length
    ? await sdb.group.findMany({ where: { id: { in: groupIds } }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } })
    : [];
  return {
    classes,
    sections: sections.map((s) => ({ id: s.id, name: s.name, classId: s.classId, isActive: s.isActive })),
    groups: groups.map((g) => ({ ...g, classIds: used.filter((u) => u.groupId === g.id).map((u) => u.classId) })),
  };
}

/** The filter shared by the list page and the Excel export, so both always show the same students. */
export function studentListWhere(query: StudentListQuery, scope: StudentScope, sessionIds: number[]): Prisma.EnrollmentWhereInput {
  const and: Prisma.EnrollmentWhereInput[] = [{ sessionId: { in: sessionIds } }];
  const limit = scopeWhere(scope);
  if (limit) and.push(limit);
  if (query.classId) and.push({ classId: query.classId });
  if (query.sectionId) and.push({ sectionId: query.sectionId });
  if (query.groupId) and.push({ groupId: query.groupId });
  if (query.gender) and.push({ student: { gender: query.gender } });
  if (query.status === "DROPOUT") and.push({ student: { status: "LEFT", leftKind: "DROPOUT" } });
  else if (query.status !== "ALL") and.push({ student: { status: query.status } });
  const search = searchWhere(interpretSearch(query.q));
  if (search) and.push(search);
  return { AND: and };
}

const LIST_ORDER: Prisma.EnrollmentOrderByWithRelationInput[] = [{ class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }, { id: "asc" }];

export async function listStudents(sdb: SchoolDb, query: StudentListQuery, scope: StudentScope, sessionIds: number[]) {
  const where = studentListWhere(query, scope, sessionIds);
  const total = await sdb.enrollment.count({ where });
  const pages = pageCount(total);
  const page = Math.min(query.page, pages); // page 9 of 3 → the last page
  const rows = await sdb.enrollment.findMany({
    where,
    orderBy: LIST_ORDER,
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      roll: true,
      class: { select: { nameBn: true, nameEn: true } },
      section: { select: { name: true } },
      group: { select: { nameBn: true, nameEn: true } },
      session: { select: { name: true } },
      student: {
        select: {
          id: true, studentCode: true, nameBn: true, nameEn: true, photoUrl: true, status: true, leftKind: true,
          guardians: { where: { isPrimary: true }, take: 1, select: { relation: true, guardian: { select: { name: true, phone: true } } } },
        },
      },
    },
  });
  // ছাত্র / ছাত্রী of the whole filtered list (not just this page), for the line above the table
  const [male, female] = query.gender
    ? [query.gender === "MALE" ? total : 0, query.gender === "FEMALE" ? total : 0]
    : await Promise.all((["MALE", "FEMALE"] as const).map((gender) => sdb.enrollment.count({ where: { AND: [where, { student: { gender } }] } })));
  return { rows, total, page, pages, genders: { male, female, other: total - male - female } };
}

export type StudentListRow = Awaited<ReturnType<typeof listStudents>>["rows"][number];

/** Most rows one Excel file may hold (a big school has a few thousand students). */
export const EXPORT_LIMIT = 10_000;

/** Every matching student (not one page), with the columns the Excel file needs. */
export async function exportStudents(sdb: SchoolDb, query: StudentListQuery, scope: StudentScope, sessionIds: number[]) {
  const where = studentListWhere(query, scope, sessionIds);
  const total = await sdb.enrollment.count({ where });
  const rows = await sdb.enrollment.findMany({
    where,
    orderBy: LIST_ORDER,
    take: EXPORT_LIMIT,
    select: {
      roll: true,
      session: { select: { name: true } },
      class: { select: { nameBn: true, nameEn: true } },
      section: { select: { name: true } },
      group: { select: { nameBn: true, nameEn: true } },
      student: {
        select: {
          studentCode: true, nameBn: true, nameEn: true, dateOfBirth: true, gender: true, religion: true, bloodGroup: true,
          birthRegNo: true, presentAddress: true, admissionDate: true, status: true, leftAt: true,
          guardians: { where: { isPrimary: true }, take: 1, select: { relation: true, guardian: { select: { name: true, phone: true } } } },
        },
      },
    },
  });
  return { rows, total, truncated: total > rows.length };
}
