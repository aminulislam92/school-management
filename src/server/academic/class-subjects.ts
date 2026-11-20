// Which subject is taught in which class (and group), its type and marks split (ADMIN, US-2.4).
// Always called with `sdb`. Rules:
//   - A two-paper subject is added as its papers (marks are entered per paper);
//     the papers always share their group and type.
//   - In a class with groups, a subject is for all groups OR for chosen groups, not both.
//   - Electives (OPTIONAL; one may be the 4th subject) only from Class Nine; RELIGION type ⇔ the subject has a religion.
import "server-only";
import type { Level, SubjectType } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { audit } from "@/server/audit";
import { PICK_MAX } from "@/server/services/electives";
import { checkSplit, withPass } from "@/server/services/marks-split";
import { canHaveGroups } from "./class-schema";
import { looseName, type CsLine } from "./class-subject-import-schema";
import { rulesFor, type ClassSubjectInput } from "./class-subject-schema";
import { fitsLevel, pickByCode } from "./subject-schema";

export * from "./class-subject-schema";

type Result = { ok: true; count?: number } | { ok: false; error: string; field?: string };

export async function listClassSubjects(sdb: SchoolDb, classId: number) {
  const rows = await sdb.classSubject.findMany({
    where: { classId },
    orderBy: [{ sortOrder: "asc" }, { subject: { code: "asc" } }],
    select: {
      id: true, groupId: true, type: true, fourthOnly: true, fourthNeedsId: true, countsInResult: true, marksMode: true, inRoutine: true, sortOrder: true,
      writtenFull: true, writtenPass: true, mcqFull: true, mcqPass: true, practicalFull: true, practicalPass: true,
      subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOfId: true, religion: true, stage: true, isActive: true } },
      group: { select: { nameBn: true, nameEn: true } },
    },
  });
  return rows;
}
export type ClassSubjectRow = Awaited<ReturnType<typeof listClassSubjects>>[number];

export function getClassSubject(sdb: SchoolDb, id: number) {
  return sdb.classSubject.findUnique({
    where: { id },
    select: {
      id: true, classId: true, groupId: true, type: true, fourthOnly: true, fourthNeedsId: true, countsInResult: true, marksMode: true, inRoutine: true, sortOrder: true,
      writtenFull: true, writtenPass: true, mcqFull: true, mcqPass: true, practicalFull: true, practicalPass: true,
      subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOfId: true, religion: true } },
      class: { select: { nameBn: true, nameEn: true, order: true, hasGroups: true } },
    },
  });
}

/**
 * Subjects that can be picked: single subjects and two-paper parents (not papers, not switched
 * off) — for a class of `level`, only its own stage's and every class's (ALL).
 */
export async function pickableSubjects(sdb: SchoolDb, level?: Level) {
  return sdb.subject.findMany({
    where: { isActive: true, paperOfId: null, ...(level ? { stage: { in: ["ALL", level] } } : {}) },
    orderBy: [{ stage: "asc" }, { code: "asc" }],
    select: { id: true, code: true, nameBn: true, nameEn: true, isCombined: true, religion: true, stage: true },
  });
}

/** The rows a picked subject becomes: itself, or its two papers. */
async function rowsFor(sdb: SchoolDb, subjectId: number) {
  const s = await sdb.subject.findUnique({
    where: { id: subjectId },
    select: { id: true, isActive: true, isCombined: true, paperOfId: true, religion: true, stage: true, papers: { orderBy: { id: "asc" }, select: { id: true } } },
  });
  if (!s || !s.isActive || s.paperOfId !== null) return null;
  return { religion: s.religion, stage: s.stage, ids: s.isCombined ? s.papers.map((p) => p.id) : [s.id] };
}

/** Class + group + type rules shared by add, edit and copy. */
async function checkPlace(
  sdb: SchoolDb,
  classId: number,
  groupId: number | null,
  type: SubjectType,
  religion: string | null,
): Promise<{ error: string; field: string } | null> {
  const cls = await sdb.schoolClass.findUnique({ where: { id: classId }, select: { isActive: true, hasGroups: true, order: true } });
  if (!cls || !cls.isActive) return { error: "class", field: "form" };
  if (groupId !== null) {
    if (!cls.hasGroups) return { error: "noGroupsInClass", field: "groupId" };
    const g = await sdb.group.findUnique({ where: { id: groupId }, select: { isActive: true } });
    if (!g?.isActive) return { error: "group", field: "groupId" };
  }
  if (type === "OPTIONAL" && !canHaveGroups(cls.order)) return { error: "optionalNineUp", field: "type" };
  if (type === "RELIGION" && !religion) return { error: "notReligionSubject", field: "type" };
  if (type !== "RELIGION" && religion) return { error: "religionNeedsType", field: "type" };
  return null;
}

/**
 * "When this is the 4th, that must be a main subject": only for a 4th-only elective, and the
 * other must be an elective of the same class that can be a main subject, for the same students
 * (all groups, or this group). Stored as the subject as offered (a two-paper subject's parent).
 */
async function checkNeeds(sdb: SchoolDb, classId: number, input: Pick<ClassSubjectInput, "type" | "fourthOnly" | "fourthNeedsId" | "groupId">, ownIds: number[]): Promise<{ value: number | null } | { error: string; field: string }> {
  if (input.fourthNeedsId === null || input.type !== "OPTIONAL" || !input.fourthOnly) return { value: null };
  const rows = await sdb.classSubject.findMany({
    where: { classId, type: "OPTIONAL", fourthOnly: false, OR: [{ subjectId: input.fourthNeedsId }, { subject: { paperOfId: input.fourthNeedsId } }] },
    select: { groupId: true, subjectId: true },
  });
  const ok = rows.some((r) => !ownIds.includes(r.subjectId) && (r.groupId === null || input.groupId === null || r.groupId === input.groupId));
  return ok ? { value: input.fourthNeedsId } : { error: "fourthNeeds", field: "fourthNeedsId" };
}

/** Is any of these subjects already in the class in a way that clashes with `groupId`? */
async function clash(sdb: SchoolDb, classId: number, subjectIds: number[], groupId: number | null, exceptIds: number[] = []) {
  const existing = await sdb.classSubject.findMany({
    where: { classId, subjectId: { in: subjectIds }, id: { notIn: exceptIds } },
    select: { groupId: true },
  });
  // "All groups" clashes with anything; a group clashes with "all groups" or the same group.
  return existing.some((e) => groupId === null || e.groupId === null || e.groupId === groupId);
}

export async function addClassSubject(sdb: SchoolDb, schoolId: number, input: ClassSubjectInput, actorId: number): Promise<Result> {
  const picked = await rowsFor(sdb, input.subjectId);
  if (!picked) return { ok: false, error: "subject", field: "subjectId" };
  const bad = await checkPlace(sdb, input.classId, input.groupId, input.type, picked.religion);
  if (bad) return { ok: false, ...bad };
  // a subject of another stage (an HSC subject for Class Nine) doesn't go into this class
  const level = (await sdb.schoolClass.findUnique({ where: { id: input.classId }, select: { level: true } }))?.level;
  if (!level || !fitsLevel(picked.stage, level)) return { ok: false, error: "stageMismatch", field: "subjectId" };

  const split = withPass(input, input);
  const wrong = checkSplit(split);
  if (wrong) return { ok: false, error: wrong.part ? `${wrong.error}:${wrong.part}` : wrong.error, field: "marks" };
  if (await clash(sdb, input.classId, picked.ids, input.groupId)) return { ok: false, error: "alreadyInClass", field: "subjectId" };
  const needs = await checkNeeds(sdb, input.classId, input, picked.ids);
  if ("error" in needs) return { ok: false, ...needs };

  const next = input.sortOrder ?? ((await sdb.classSubject.aggregate({ where: { classId: input.classId }, _max: { sortOrder: true } }))._max.sortOrder ?? 0) + 1;
  await sdb.$transaction(async (tx) => {
    for (const [i, subjectId] of picked.ids.entries()) {
      await tx.classSubject.create({ data: { classId: input.classId, subjectId, groupId: input.groupId, type: input.type, fourthOnly: input.type === "OPTIONAL" && input.fourthOnly, fourthNeedsId: needs.value, ...rulesFor(input), sortOrder: next + i, ...split } });
    }
    await tx.auditLog.create({
      data: { schoolId, userId: actorId, action: "CREATE", entity: "ClassSubject", entityId: `${input.classId}:${picked.ids.join(",")}`, after: { ...input, ...split } },
    });
  });
  return { ok: true, count: picked.ids.length };
}

/** Change type, group, marks and order of one row. Type and group follow to the sibling paper. */
export async function updateClassSubject(sdb: SchoolDb, schoolId: number, id: number, input: ClassSubjectInput, actorId: number): Promise<Result> {
  const before = await getClassSubject(sdb, id);
  if (!before) return { ok: false, error: "notFound", field: "form" };
  const bad = await checkPlace(sdb, before.classId, input.groupId, input.type, before.subject.religion);
  if (bad) return { ok: false, ...bad };
  const split = withPass(input, input);
  const wrong = checkSplit(split);
  if (wrong) return { ok: false, error: wrong.part ? `${wrong.error}:${wrong.part}` : wrong.error, field: "marks" };

  // The other paper of the same two-paper subject, in this class and group.
  const siblings = before.subject.paperOfId
    ? await sdb.classSubject.findMany({
        where: { classId: before.classId, groupId: before.groupId, id: { not: id }, subject: { paperOfId: before.subject.paperOfId } },
        select: { id: true, subjectId: true },
      })
    : [];
  const ids = [id, ...siblings.map((s) => s.id)];
  if (input.groupId !== before.groupId && (await clash(sdb, before.classId, [before.subject.id, ...siblings.map((s) => s.subjectId)], input.groupId, ids))) {
    return { ok: false, error: "alreadyInClass", field: "groupId" };
  }
  const needs = await checkNeeds(sdb, before.classId, input, [before.subject.id, ...siblings.map((s) => s.subjectId)]);
  if ("error" in needs) return { ok: false, ...needs };

  await sdb.$transaction([
    sdb.classSubject.update({ where: { id }, data: { ...split, sortOrder: input.sortOrder ?? before.sortOrder } }),
    sdb.classSubject.updateMany({ where: { id: { in: ids } }, data: { type: input.type, groupId: input.groupId, fourthOnly: input.type === "OPTIONAL" && input.fourthOnly, fourthNeedsId: needs.value, ...rulesFor(input) } }),
    sdb.auditLog.create({
      data: {
        schoolId, userId: actorId, action: "UPDATE", entity: "ClassSubject", entityId: String(id),
        before: { type: before.type, groupId: before.groupId, fourthOnly: before.fourthOnly, fourthNeedsId: before.fourthNeedsId, countsInResult: before.countsInResult, marksMode: before.marksMode, inRoutine: before.inRoutine, writtenFull: before.writtenFull, writtenPass: before.writtenPass, mcqFull: before.mcqFull, mcqPass: before.mcqPass, practicalFull: before.practicalFull, practicalPass: before.practicalPass },
        after: { type: input.type, groupId: input.groupId, fourthOnly: input.type === "OPTIONAL" && input.fourthOnly, fourthNeedsId: needs.value, ...rulesFor(input), ...split },
      },
    }),
  ]);
  return { ok: true };
}

/** Remove a subject (with its sibling paper) from a class — not once exams or 4th-subject choices use it. */
export async function removeClassSubject(sdb: SchoolDb, schoolId: number, id: number, actorId: number): Promise<Result> {
  const row = await getClassSubject(sdb, id);
  if (!row) return { ok: false, error: "notFound" };
  const family = row.subject.paperOfId
    ? await sdb.classSubject.findMany({ where: { classId: row.classId, groupId: row.groupId, subject: { paperOfId: row.subject.paperOfId } }, select: { id: true, subjectId: true } })
    : [{ id, subjectId: row.subject.id }];
  const subjectIds = family.map((f) => f.subjectId);

  // Every exam keeps its own copy of who sits the subject (T9.1), so an exam with marks in it
  // keeps the subject and its results stay as they are; an exam without marks in it loses it
  // too (a subject added twice by mistake, a subject dropped from the curriculum). Exam subjects
  // still without their own copy (none after the T9.1 migration) hold it back, as before.
  // A student's 4th-subject choice this session → refused.
  const [exams, chosen] = await Promise.all([
    sdb.examSubject.findMany({ where: { classId: row.classId, subjectId: { in: subjectIds } }, select: { id: true, sits: true, exam: { select: { name: true } }, _count: { select: { marks: true } } } }),
    sdb.enrollment.count({ where: { classId: row.classId, optionalSubjectId: { in: subjectIds }, session: { isCurrent: true } } }),
  ]);
  const unsafe = [...new Set(exams.filter((e) => e._count.marks > 0 && e.sits === null).map((e) => e.exam.name))];
  if (unsafe.length) return { ok: false, error: `classSubjectMarks:${unsafe.join(", ").replace(/:/g, " ")}` };
  if (chosen > 0) return { ok: false, error: "classSubjectChosen" };
  const unmarked = exams.filter((e) => e._count.marks === 0);

  await sdb.$transaction([
    sdb.examSubject.deleteMany({ where: { id: { in: unmarked.map((e) => e.id) } } }),
    sdb.classSubject.deleteMany({ where: { id: { in: family.map((f) => f.id) } } }),
    sdb.auditLog.create({
      data: {
        schoolId, userId: actorId, action: "DELETE", entity: "ClassSubject", entityId: `${row.classId}:${subjectIds.join(",")}`,
        before: { type: row.type, groupId: row.groupId, ...(unmarked.length ? { exams: [...new Set(unmarked.map((e) => e.exam.name))].join(", ") } : {}) },
      },
    }),
  ]);
  return { ok: true };
}

/**
 * Copy another class's subjects (type, group, marks) into this class. Subjects already
 * here are skipped; group subjects are skipped if this class has no groups; 4th subjects
 * are skipped below Class Nine; another stage's subjects (Class Ten's into Class Eleven) too.
 */
export async function copyClassSubjects(sdb: SchoolDb, schoolId: number, fromClassId: number, toClassId: number, actorId: number): Promise<Result> {
  if (fromClassId === toClassId) return { ok: false, error: "sameClass" };
  const [from, to] = await Promise.all([
    sdb.schoolClass.findUnique({ where: { id: fromClassId }, select: { id: true } }),
    sdb.schoolClass.findUnique({ where: { id: toClassId }, select: { isActive: true, hasGroups: true, order: true, level: true } }),
  ]);
  if (!from || !to?.isActive) return { ok: false, error: "class" };

  const source = await listClassSubjects(sdb, fromClassId);
  const here = await listClassSubjects(sdb, toClassId);
  const hereSubjects = new Set(here.map((h) => h.subject.id));
  let order = Math.max(0, ...here.map((h) => h.sortOrder));
  const copy = source.filter(
    (s) =>
      s.subject.isActive && !hereSubjects.has(s.subject.id) && (s.groupId === null || to.hasGroups) && (s.type !== "OPTIONAL" || canHaveGroups(to.order)) && fitsLevel(s.subject.stage, to.level),
  );
  if (copy.length === 0) return { ok: false, error: "nothingToCopy" };

  await sdb.$transaction(async (tx) => {
    for (const s of copy) {
      const { writtenFull, writtenPass, mcqFull, mcqPass, practicalFull, practicalPass } = s;
      await tx.classSubject.create({
        data: { classId: toClassId, subjectId: s.subject.id, groupId: s.groupId, type: s.type, fourthOnly: s.fourthOnly, fourthNeedsId: s.fourthNeedsId, countsInResult: s.countsInResult, marksMode: s.marksMode, inRoutine: s.inRoutine, sortOrder: ++order, writtenFull, writtenPass, mcqFull, mcqPass, practicalFull, practicalPass },
      });
    }
    await tx.auditLog.create({
      data: { schoolId, userId: actorId, action: "COPY", entity: "ClassSubject", entityId: `${fromClassId}->${toClassId}`, after: { subjects: copy.map((c) => c.subject.code) } },
    });
  });
  return { ok: true, count: copy.length };
}

// ── Many at once, from a CSV file ──────────────────────────────────────

const same = (a: string, b: string) => looseName(a) === looseName(b);

/**
 * What each line of the file means in this school, and what will happen to it: new, already in
 * the class (skipped), or wrong (with why). Same rules as the one-at-a-time form.
 */
export async function planClassSubjectImport(sdb: SchoolDb, lines: CsLine[]) {
  const [classes, groups, subjects, existing] = await Promise.all([
    sdb.schoolClass.findMany({ where: { isActive: true }, select: { id: true, nameBn: true, nameEn: true, order: true, hasGroups: true, level: true } }),
    sdb.group.findMany({ where: { isActive: true }, select: { id: true, nameBn: true, nameEn: true } }),
    sdb.subject.findMany({ select: { id: true, code: true, nameBn: true, nameEn: true, isActive: true, isCombined: true, paperOfId: true, religion: true, stage: true, papers: { orderBy: { id: "asc" }, select: { id: true } } } }),
    sdb.classSubject.findMany({ select: { classId: true, subjectId: true, groupId: true } }),
  ]);
  const byId = new Map(subjects.map((s) => [s.id, s]));
  // what is (or will be) in each class: from the database, then from earlier lines of the file
  const taken = existing.map((e) => ({ classId: e.classId, subjectId: e.subjectId, groupId: e.groupId, line: 0 }));
  const clashWith = (classId: number, ids: number[], groupId: number | null) =>
    taken.find((t) => t.classId === classId && ids.includes(t.subjectId) && (groupId === null || t.groupId === null || t.groupId === groupId));

  return lines.map((l) => {
    const errors = [...l.errors];
    const cls = l.className ? classes.find((c) => same(c.nameBn, l.className) || same(c.nameEn, l.className)) : undefined;
    if (l.className && !cls) errors.push("classUnknown");
    // the code in the class's own stage (SSC 109 for Class Nine, HSC 109 for Class Eleven), else ALL
    const found = l.code && cls ? pickByCode(subjects, l.code, cls.level) : null;
    let subject = found && found !== "wrongStage" ? found : undefined;
    if (subject?.paperOfId) subject = byId.get(subject.paperOfId); // a paper's code means its whole subject
    if (found === "wrongStage") errors.push("subjectWrongStage");
    else if (l.code && cls && !subject) errors.push("subjectUnknown");
    else if (subject && !subject.isActive) errors.push("subjectOff");
    const group = l.group ? groups.find((g) => same(g.nameBn, l.group) || same(g.nameEn, l.group)) : null;
    if (l.group && !group) errors.push("groupUnknown");
    if (group && cls && !cls.hasGroups) errors.push("noGroupsInClass");
    const type = l.type ?? (subject?.religion ? "RELIGION" : "COMPULSORY");
    if (cls && type === "OPTIONAL" && !canHaveGroups(cls.order)) errors.push("optionalNineUp");
    if (subject && type === "RELIGION" && !subject.religion) errors.push("notReligionSubject");
    if (subject && type !== "RELIGION" && subject.religion) errors.push("religionNeedsType");

    const ids = subject ? (subject.isCombined ? subject.papers.map((p) => p.id) : [subject.id]) : [];
    const shown = {
      ...l, errors,
      classLabel: cls ? { nameBn: cls.nameBn, nameEn: cls.nameEn } : null,
      subjectLabel: subject ? { code: subject.code, nameBn: subject.nameBn, nameEn: subject.nameEn, isCombined: subject.isCombined } : null,
      groupLabel: group ? { nameBn: group.nameBn, nameEn: group.nameEn } : null,
      type,
    };
    if (errors.length || !cls || !subject || !l.split) return { ...shown, status: "error" as const, row: null };
    const hit = clashWith(cls.id, ids, group?.id ?? null);
    if (hit && hit.line > 0) return { ...shown, errors: [`dupInFile:${hit.line}`], status: "error" as const, row: null };
    if (hit) return { ...shown, status: "exists" as const, row: null };
    for (const id of ids) taken.push({ classId: cls.id, subjectId: id, groupId: group?.id ?? null, line: l.line });
    return { ...shown, status: "new" as const, row: { classId: cls.id, subjectIds: ids, groupId: group?.id ?? null, type, fourthOnly: type === "OPTIONAL" && l.fourthOnly, split: l.split } };
  });
}
export type PlannedCsLine = Awaited<ReturnType<typeof planClassSubjectImport>>[number];

/** Save the new lines, all or nothing, each after the class's last subject; one audit line. */
export async function importClassSubjects(sdb: SchoolDb, schoolId: number, lines: CsLine[], actorId: number) {
  const plan = await planClassSubjectImport(sdb, lines);
  const fresh = plan.filter((l) => l.status === "new");
  if (fresh.length === 0) return { added: 0, plan };
  const maxes = await sdb.classSubject.groupBy({ by: ["classId"], _max: { sortOrder: true } });
  const next = new Map(maxes.map((m) => [m.classId, m._max.sortOrder ?? 0]));
  await sdb.$transaction(async (tx) => {
    for (const l of fresh) {
      const r = l.row!;
      for (const subjectId of r.subjectIds) {
        const order = (next.get(r.classId) ?? 0) + 1;
        next.set(r.classId, order);
        await tx.classSubject.create({ data: { classId: r.classId, subjectId, groupId: r.groupId, type: r.type, fourthOnly: r.fourthOnly, sortOrder: order, ...r.split } });
      }
    }
    await tx.auditLog.create({
      data: {
        schoolId, userId: actorId, action: "IMPORT", entity: "ClassSubject", entityId: "csv",
        after: { added: fresh.length, lines: fresh.map((l) => `${l.classLabel!.nameEn}:${l.subjectLabel!.code}${l.groupLabel ? `:${l.groupLabel.nameEn}` : ""}`).join(", ") },
      },
    });
  }, { timeout: 60_000 });
  return { added: fresh.length, plan };
}

// ── Elective rules (how many electives to take, a 4th required) ────────────

export const listElectiveRules = (sdb: SchoolDb, classId: number) =>
  sdb.electiveRule.findMany({ where: { classId }, select: { id: true, groupId: true, pick: true, fourthRequired: true } });

/**
 * Set (or with `pick: null` clear) the rule of a class, or of one group of it. Only classes that
 * have electives (Nine up). The group's rule wins over the class's (services/electives.ts ruleFor).
 * MySQL lets NULLs repeat in a unique key, so the row is found first instead of an upsert.
 */
export async function saveElectiveRule(
  sdb: SchoolDb, schoolId: number,
  input: { classId: number; groupId: number | null; pick: number | null; fourthRequired: boolean },
  actorId: number,
): Promise<Result> {
  const cls = await sdb.schoolClass.findUnique({ where: { id: input.classId }, select: { isActive: true, order: true, hasGroups: true, nameEn: true } });
  if (!cls?.isActive || !canHaveGroups(cls.order)) return { ok: false, error: "class" };
  const group = input.groupId === null ? null : await sdb.group.findUnique({ where: { id: input.groupId }, select: { nameEn: true } });
  if (input.groupId !== null && (!group || !cls.hasGroups)) return { ok: false, error: "group" };
  if (input.pick !== null && !(Number.isInteger(input.pick) && input.pick >= 1 && input.pick <= PICK_MAX)) return { ok: false, error: "pick" };

  const before = await sdb.electiveRule.findFirst({ where: { classId: input.classId, groupId: input.groupId } });
  const entityId = `${cls.nameEn}${group ? `:${group.nameEn}` : ""}`;
  await sdb.$transaction(async (tx) => {
    if (input.pick === null) {
      if (before) await tx.electiveRule.delete({ where: { id: before.id } });
    } else if (before) {
      await tx.electiveRule.update({ where: { id: before.id }, data: { pick: input.pick, fourthRequired: input.fourthRequired } });
    } else {
      await tx.electiveRule.create({ data: { schoolId, classId: input.classId, groupId: input.groupId, pick: input.pick, fourthRequired: input.fourthRequired } });
    }
    await audit(tx, {
      schoolId, userId: actorId, action: input.pick === null ? "DELETE" : before ? "UPDATE" : "CREATE", entity: "ElectiveRule", entityId,
      before: before ? { pick: before.pick, fourthRequired: before.fourthRequired } : undefined,
      after: input.pick === null ? undefined : { pick: input.pick, fourthRequired: input.fourthRequired },
    });
  });
  return { ok: true };
}
