// Who sits which subject: a section's students against its class's subjects (compulsory, religion,
// electives and the 4th), with how many take each, and the students whose subjects don't add up
// (electives against the class's rule, no religion subject for their religion) — caught here,
// before a result comes out one subject short. Also one student's whole list for the profile.
// Always `sdb`. A two-paper subject is one column (its papers go together).
import "server-only";
import type { Religion, SubjectType } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { checkElectives, ruleFor, neededFor } from "@/server/services/electives";
import { hasReligionSubject, sitsSubject } from "@/server/services/marks";
import { toEnglishDigits } from "@/lib/bangla";
import { audit } from "@/server/audit";
import { checkEnrollment } from "./enrollment-check";

type Row = {
  type: SubjectType; groupId: number | null; fourthOnly: boolean; fourthNeedsId: number | null; sortOrder: number;
  subject: { id: number; code: string; nameBn: string; nameEn: string; paperOfId: number | null; religion: Religion | null; paperOf: { id: number; code: string; nameBn: string; nameEn: string } | null };
};
type Student = { groupId: number | null; religion: Religion; electives: number[]; optionalSubjectId: number | null };

export type SubjectColumn = { key: number; code: string; nameBn: string; nameEn: string; type: SubjectType; fourthOnly: boolean; groups: (number | null)[] };
/** What a student has in one column: "main", "fourth", or (religion) the subject; null = not theirs. */
export type Cell = { kind: "main" | "fourth" } | { kind: "religion"; code: string; nameBn: string; nameEn: string } | null;
export type SubjectProblem = { code: "electiveCount" | "fourthRequired" | "fourthOnly" | "fourthNotTaken" | "fourthNeeds" | "noReligionSubject" | "noGroup"; n?: number; subject?: string };

const ROW_SELECT = {
  type: true, groupId: true, fourthOnly: true, fourthNeedsId: true, sortOrder: true,
  subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOfId: true, religion: true, paperOf: { select: { id: true, code: true, nameBn: true, nameEn: true } } } },
} as const;

/** The class's subjects as columns: one per subject (two papers once), religion subjects together as one. */
function columnsOf(rows: Row[]) {
  const subjects = new Map<number, { col: SubjectColumn; rows: Row[]; order: number }>();
  for (const r of rows) {
    const s = r.subject.paperOf ?? r.subject;
    const key = s.id;
    const had = subjects.get(key);
    if (had) {
      had.rows.push(r);
      had.order = Math.min(had.order, r.sortOrder);
    } else {
      subjects.set(key, { col: { key, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, type: r.type, fourthOnly: r.fourthOnly, groups: [] }, rows: [r], order: r.sortOrder });
    }
  }
  for (const c of subjects.values()) c.col.groups = [...new Set(c.rows.map((r) => r.groupId))]; // who it is offered to (null = everyone)
  return [...subjects.values()].sort((a, b) => a.order - b.order || a.col.code.localeCompare(b.col.code));
}

/** One student's cells and problems against the class's subjects. */
function placeStudent(all: ReturnType<typeof columnsOf>, rules: { groupId: number | null; pick: number; fourthRequired: boolean }[], st: Student, classHasGroups: boolean) {
  const cells = new Map<number, Cell>();
  let religion: Cell = null;
  for (const c of all) {
    // a subject's papers share their type and group: the first paper decides
    const first = c.rows[0];
    const sits = sitsSubject(first.subject, c.rows.filter((r) => r.subject.id === first.subject.id), st);
    if (!sits) continue;
    if (c.col.type === "RELIGION") {
      if (first.subject.religion === null || first.subject.religion === st.religion) religion ??= { kind: "religion", code: c.col.code, nameBn: c.col.nameBn, nameEn: c.col.nameEn };
      continue;
    }
    cells.set(c.col.key, { kind: st.optionalSubjectId === c.col.key ? "fourth" : "main" });
  }

  const problems: SubjectProblem[] = [];
  const offered = all.filter((c) => c.col.type === "OPTIONAL" && c.rows.some((r) => r.groupId === null || r.groupId === st.groupId));
  if (classHasGroups && st.groupId === null && all.some((c) => c.rows.some((r) => r.groupId !== null))) problems.push({ code: "noGroup" });
  if (offered.length > 0) {
    const chosen = [...new Set(st.electives.map((id) => all.find((c) => c.rows.some((r) => r.subject.id === id))?.col.key).filter((k): k is number => k !== undefined))];
    const alongside = offered.map((c) => ({ id: c.col.key, code: c.col.code }));
    const wrong = checkElectives(chosen, st.optionalSubjectId, offered.map((c) => ({ id: c.col.key, fourthOnly: c.col.fourthOnly, needs: neededFor(c.rows[0].fourthNeedsId, c.col.code, c.col.fourthOnly, alongside) })), ruleFor(rules, st.groupId));
    if (wrong) {
      const named = wrong.subjectId ? all.find((c) => c.col.key === wrong.subjectId)?.col.code : undefined;
      problems.push({ code: wrong.code, n: wrong.n, subject: named });
    }
  }
  const setup = all.flatMap((c) => c.rows.map((r) => ({ type: r.type, groupId: r.groupId, religion: r.subject.religion })));
  if (hasReligionSubject(setup, st) === false) problems.push({ code: "noReligionSubject" });
  return { cells, religion, problems };
}

/**
 * Which students to show: a class (its subjects are the columns), then optionally one section,
 * one group, and a search — a name, a Student ID or a roll. `sectionIds`: the sections this user
 * may see in the class (a teacher's own), null = all.
 */
export type SubjectFilter = { classId: number; sectionId: number | null; groupId: number | null; q: string; sectionIds: number[] | null };

/** A class's students (this session, filtered) against its subjects, with the totals; null when the class isn't this school's. */
export async function subjectTable(sdb: SchoolDb, f: SubjectFilter, sessionIds: number[]) {
  const cls = await sdb.schoolClass.findUnique({ where: { id: f.classId }, select: { id: true, nameBn: true, nameEn: true, hasGroups: true } });
  if (!cls) return null;
  const q = toEnglishDigits(f.q).trim();
  const search = q
    ? /^\d{1,3}$/.test(q)
      ? { roll: Number(q) }
      : { student: { OR: [{ studentCode: { contains: q } }, { nameEn: { contains: q } }, { nameBn: { contains: q } }] } }
    : {};
  const sectionWhere = f.sectionId !== null ? { sectionId: f.sectionId } : f.sectionIds !== null ? { sectionId: { in: f.sectionIds } } : {};
  if (f.sectionId !== null && f.sectionIds !== null && !f.sectionIds.includes(f.sectionId)) return null;
  const [rows, rules, enrollments] = await Promise.all([
    sdb.classSubject.findMany({ where: { classId: cls.id, subject: { isActive: true } }, select: ROW_SELECT }),
    sdb.electiveRule.findMany({ where: { classId: cls.id }, select: { groupId: true, pick: true, fourthRequired: true } }),
    sdb.enrollment.findMany({
      where: {
        classId: cls.id, sessionId: { in: sessionIds }, status: "ACTIVE", student: { status: "ACTIVE" },
        ...sectionWhere, ...(f.groupId !== null ? { groupId: f.groupId } : {}), ...search,
      },
      orderBy: [{ section: { name: "asc" } }, { roll: "asc" }],
      select: {
        id: true, roll: true, groupId: true, optionalSubjectId: true,
        section: { select: { id: true, name: true, groupId: true } },
        electives: { select: { subjectId: true } },
        group: { select: { nameBn: true, nameEn: true } },
        student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true, religion: true } },
      },
    }),
  ]);
  const all = columnsOf(rows);
  const students = enrollments.map((e) => {
    const placed = placeStudent(all, rules, { groupId: e.groupId, religion: e.student.religion, electives: e.electives.map((x) => x.subjectId), optionalSubjectId: e.optionalSubjectId }, cls.hasGroups);
    // what the editor starts from: the group, the electives as offered (a paper → its subject), the 4th
    const electiveKeys = [...new Set(e.electives.map((x) => all.find((c) => c.rows.some((r) => r.subject.id === x.subjectId))?.col.key).filter((k): k is number => k !== undefined))];
    return {
      enrollmentId: e.id, roll: e.roll, section: e.section.name, sectionGroupId: e.section.groupId, group: e.group, groupId: e.groupId, electiveKeys, fourthKey: e.optionalSubjectId,
      ...e.student, ...placed,
    };
  });
  // the columns these students have (all the class's when nobody is shown), religion as one
  const used = (key: number) => students.length === 0 || students.some((s) => s.cells.has(key));
  const columns = all.filter((c) => c.col.type !== "RELIGION" && used(c.col.key)).map((c) => c.col);
  const hasReligion = all.some((c) => c.col.type === "RELIGION");
  const totals = Object.fromEntries(columns.map((c) => [c.key, { main: students.filter((s) => s.cells.get(c.key)?.kind === "main").length, fourth: students.filter((s) => s.cells.get(c.key)?.kind === "fourth").length }]));
  const religions = new Map<string, { code: string; nameBn: string; nameEn: string; n: number }>();
  for (const s of students) if (s.religion?.kind === "religion") {
    const had = religions.get(s.religion.code);
    if (had) had.n++;
    else religions.set(s.religion.code, { code: s.religion.code, nameBn: s.religion.nameBn, nameEn: s.religion.nameEn, n: 1 });
  }
  const groups = cls.hasGroups ? await sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }) : [];
  return {
    class: cls,
    // for fixing: every elective of the class (even one nobody takes yet), the groups to pick from, the rules
    electiveColumns: all.filter((c) => c.col.type === "OPTIONAL").map((c, _i, opt) => {
      // alongside: the electives offered to the same students (its groups, or everyone)
      const alongside = opt.filter((x) => x.col.groups.includes(null) || c.col.groups.includes(null) || x.col.groups.some((g) => c.col.groups.includes(g))).map((x) => ({ id: x.col.key, code: x.col.code }));
      return { ...c.col, needs: neededFor(c.rows[0].fourthNeedsId, c.col.code, c.col.fourthOnly, alongside) };
    }),
    groups,
    rules,
    columns,
    hasReligion,
    manySections: new Set(students.map((s) => s.section)).size > 1,
    students: students.map((s) => ({ ...s, cells: Object.fromEntries(s.cells) as Record<number, Cell> })),
    totals,
    religions: [...religions.values()],
    withProblems: students.filter((s) => s.problems.length > 0).length,
  };
}
export type SubjectTable = NonNullable<Awaited<ReturnType<typeof subjectTable>>>;

/** One section's table (all its students). */
export async function sectionSubjects(sdb: SchoolDb, sectionId: number, sessionIds: number[]) {
  const section = await sdb.section.findUnique({ where: { id: sectionId }, select: { classId: true } });
  return section ? subjectTable(sdb, { classId: section.classId, sectionId, groupId: null, q: "", sectionIds: null }, sessionIds) : null;
}

/** One enrollment's whole list of subjects (profile): compulsory, religion, electives and the 4th, in the class's order. */
export async function enrollmentSubjects(sdb: SchoolDb, enrollmentId: number) {
  const e = await sdb.enrollment.findUnique({
    where: { id: enrollmentId },
    select: { classId: true, groupId: true, optionalSubjectId: true, electives: { select: { subjectId: true } }, class: { select: { hasGroups: true } }, student: { select: { religion: true } } },
  });
  if (!e) return null;
  const [rows, rules] = await Promise.all([
    sdb.classSubject.findMany({ where: { classId: e.classId, subject: { isActive: true } }, select: ROW_SELECT }),
    sdb.electiveRule.findMany({ where: { classId: e.classId }, select: { groupId: true, pick: true, fourthRequired: true } }),
  ]);
  const all = columnsOf(rows);
  const placed = placeStudent(all, rules, { groupId: e.groupId, religion: e.student.religion, electives: e.electives.map((x) => x.subjectId), optionalSubjectId: e.optionalSubjectId }, e.class.hasGroups);
  const list: { code: string; nameBn: string; nameEn: string; kind: "COMPULSORY" | "RELIGION" | "OPTIONAL" | "FOURTH" }[] = [];
  for (const c of all) {
    if (c.col.type === "RELIGION") {
      if (placed.religion?.kind === "religion" && placed.religion.code === c.col.code) list.push({ ...placed.religion, kind: "RELIGION" });
      continue;
    }
    const cell = placed.cells.get(c.col.key);
    if (cell) list.push({ code: c.col.code, nameBn: c.col.nameBn, nameEn: c.col.nameEn, kind: cell.kind === "fourth" ? "FOURTH" : c.col.type === "OPTIONAL" ? "OPTIONAL" : "COMPULSORY" });
  }
  return { list, problems: placed.problems };
}

// ── Fixing them in one go ──────────────────────────────────────────────

export type SubjectChange = { enrollmentId: number; groupId: number | null; electives: number[]; fourth: number | null };
export type SubjectSaveResult = { saved: number; errors: Record<number, string> };

/**
 * Save several students' group, electives and 4th from the section's list. Each one goes through
 * the same rules as the admission / edit form (checkEnrollment); the ones that pass are saved
 * (with the change in the student's history), the others come back with their reason.
 */
export async function saveSectionSubjects(sdb: SchoolDb, schoolId: number, sectionId: number, sessionIds: number[], changes: SubjectChange[], actorId: number): Promise<SubjectSaveResult> {
  return saveSubjects(sdb, schoolId, { sectionId }, sessionIds, changes, actorId);
}

/** The same, for the students of a class (or one section of it) — what the list showed. */
export async function saveSubjects(sdb: SchoolDb, schoolId: number, where: { classId: number } | { sectionId: number }, sessionIds: number[], changes: SubjectChange[], actorId: number): Promise<SubjectSaveResult> {
  const errors: Record<number, string> = {};
  let saved = 0;
  const enrollments = await sdb.enrollment.findMany({
    where: { id: { in: changes.map((c) => c.enrollmentId) }, ...where, sessionId: { in: sessionIds }, status: "ACTIVE" },
    select: {
      id: true, sessionId: true, sectionId: true, roll: true, groupId: true, optionalSubjectId: true, studentId: true,
      group: { select: { nameEn: true } },
      optionalSubject: { select: { code: true } },
      electives: { select: { subject: { select: { code: true, paperOf: { select: { code: true } } } } } },
    },
  });
  for (const c of changes) {
    const e = enrollments.find((x) => x.id === c.enrollmentId);
    if (!e) {
      errors[c.enrollmentId] = "notFound";
      continue;
    }
    if (c.fourth !== null && !c.electives.includes(c.fourth)) {
      errors[c.enrollmentId] = "fourthNotTaken";
      continue;
    }
    const check = await checkEnrollment(
      sdb,
      { sessionId: e.sessionId, sectionId: e.sectionId, roll: e.roll, groupId: c.groupId, electiveSubjectIds: [...new Set(c.electives)], optionalSubjectId: c.fourth },
      { exceptEnrollmentId: e.id, keepSectionId: e.sectionId },
    );
    if (!check.ok) {
      errors[c.enrollmentId] = check.code;
      continue;
    }
    // readable before / after for the student's history: group name, subject codes
    const [group, subjects] = await Promise.all([
      check.groupId ? sdb.group.findUnique({ where: { id: check.groupId }, select: { nameEn: true } }) : null,
      sdb.subject.findMany({ where: { id: { in: c.electives } }, select: { id: true, code: true } }),
    ]);
    const code = new Map(subjects.map((x) => [x.id, x.code]));
    const before = {
      group: e.group?.nameEn ?? null,
      electives: [...new Set(e.electives.map((x) => x.subject.paperOf?.code ?? x.subject.code))].sort(),
      fourth: e.optionalSubject?.code ?? null,
    };
    const after = { group: group?.nameEn ?? null, electives: [...new Set(c.electives.map((id) => code.get(id) ?? String(id)))].sort(), fourth: c.fourth ? (code.get(c.fourth) ?? null) : null };
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    await sdb.$transaction(async (tx) => {
      await tx.enrollment.update({ where: { id: e.id }, data: { groupId: check.groupId, optionalSubjectId: c.fourth } });
      await tx.enrollmentSubject.deleteMany({ where: { enrollmentId: e.id } });
      if (check.electiveRows.length) await tx.enrollmentSubject.createMany({ data: check.electiveRows.map((subjectId) => ({ schoolId, enrollmentId: e.id, subjectId })) });
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Student", entityId: e.studentId, before, after });
    });
    saved++;
  }
  return { saved, errors };
}
