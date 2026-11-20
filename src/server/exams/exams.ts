// Exams (ADMIN, US-7.1). Always called with `sdb`.
// An exam belongs to a session and covers some classes. For each class it gets its own copy of
// the class's subjects with their marks split (written / MCQ / practical, full and pass) — copied
// from academic setup (ClassSubject) when the class is added, then editable for this exam alone.
// A subject that already has marks keeps them: its full marks can't drop below a mark entered,
// and a class with marks can't be taken out of the exam.
import "server-only";
import { addIrregularSubjects } from "./irregular-subjects";
import type { Level } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import { sessionTypeOf } from "@/server/academic/teachers";
import type { SchoolDb } from "@/server/db/school-db";
import type { ExamInput, ExamSubjectRow } from "./exam-schema";

type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];
export type ExamResult = { ok: true; id: number } | { ok: false; errors: Record<string, string> };
const fail = (field: string, code: string): ExamResult => ({ ok: false, errors: { [field]: code } });
const SPLIT = { writtenFull: true, writtenPass: true, mcqFull: true, mcqPass: true, practicalFull: true, practicalPass: true } as const;

/** All exams, newest session first, then by start date. */
export async function listExams(sdb: SchoolDb, sessionId?: number) {
  const exams = await sdb.exam.findMany({
    where: sessionId ? { sessionId } : {},
    orderBy: [{ session: { startDate: "desc" } }, { startDate: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true, type: true, startDate: true, endDate: true, marksLocked: true,
      session: { select: { id: true, name: true, isCurrent: true } },
      classes: { orderBy: { class: { order: "asc" } }, select: { class: { select: { id: true, nameBn: true, nameEn: true } } } },
      _count: { select: { subjects: true } },
    },
  });
  return exams.map((e) => ({ ...e, startDate: e.startDate && ymdOf(e.startDate), endDate: e.endDate && ymdOf(e.endDate), classes: e.classes.map((c) => c.class), subjects: e._count.subjects }));
}

export async function getExam(sdb: SchoolDb, id: number) {
  const e = await sdb.exam.findUnique({
    where: { id },
    select: {
      id: true, name: true, type: true, startDate: true, endDate: true, marksLocked: true, sessionId: true,
      session: { select: { id: true, name: true, type: true } },
      classes: { orderBy: { class: { order: "asc" } }, select: { class: { select: { id: true, nameBn: true, nameEn: true, level: true } } } },
      subjects: {
        orderBy: [{ id: "asc" }],
        select: { id: true, classId: true, examDate: true, irregularOnly: true, ...SPLIT, subject: { select: { id: true, code: true, nameBn: true, nameEn: true } }, _count: { select: { marks: true } } },
      },
      _count: { select: { invoices: true, resultBatches: true } },
    },
  });
  if (!e) return null;
  return {
    ...e,
    startDate: e.startDate && ymdOf(e.startDate),
    endDate: e.endDate && ymdOf(e.endDate),
    classes: e.classes.map((c) => c.class),
    subjects: e.subjects.map(({ _count, ...s }) => ({ ...s, examDate: s.examDate && ymdOf(s.examDate), marks: _count.marks })),
    marks: e.subjects.reduce((n, s) => n + s._count.marks, 0),
  };
}
export type ExamDetail = NonNullable<Awaited<ReturnType<typeof getExam>>>;

/** Session and classes through sdb (never trust ids from a form); classes must fit the session. */
async function checkSessionAndClasses(sdb: SchoolDb, input: ExamInput) {
  const session = await sdb.academicSession.findUnique({ where: { id: input.sessionId }, select: { id: true, type: true, name: true } });
  if (!session) return { error: fail("sessionId", "session") };
  const classes = await sdb.schoolClass.findMany({ where: { id: { in: input.classIds }, isActive: true }, select: { id: true, level: true, nameEn: true } });
  if (classes.length !== input.classIds.length || classes.some((c) => sessionTypeOf(c.level as Level) !== session.type)) return { error: fail("classIds", "classes") };
  return { session, classes };
}

/**
 * The class's subjects from academic setup, one per subject (a subject set for several groups
 * once), and the old-curriculum subjects its irregular board candidates sit (T8.8).
 */
async function copySubjects(tx: Tx, examId: number, classIds: number[]) {
  if (classIds.length === 0) return 0;
  const rows = await tx.classSubject.findMany({
    where: { classId: { in: classIds }, subject: { isActive: true } },
    orderBy: [{ classId: "asc" }, { sortOrder: "asc" }, { groupId: "asc" }, { id: "asc" }],
    select: { classId: true, subjectId: true, ...SPLIT },
  });
  const seen = new Set<string>();
  const data = rows.filter((r) => !seen.has(`${r.classId}:${r.subjectId}`) && seen.add(`${r.classId}:${r.subjectId}`)).map((r) => ({ examId, ...r }));
  if (data.length) await tx.examSubject.createMany({ data });
  return data.length + (await addIrregularSubjects(tx, examId, classIds));
}

export async function createExam(sdb: SchoolDb, schoolId: number, input: ExamInput, actorId: number): Promise<ExamResult> {
  const checked = await checkSessionAndClasses(sdb, input);
  if ("error" in checked) return checked.error!;
  const id = await sdb.$transaction(async (tx) => {
    const exam = await tx.exam.create({
      data: {
        schoolId, sessionId: input.sessionId, name: input.name, type: input.type,
        startDate: input.startDate ? dateOnly(input.startDate) : null, endDate: input.endDate ? dateOnly(input.endDate) : null,
        classes: { create: input.classIds.map((classId) => ({ classId })) },
      },
    });
    const subjects = await copySubjects(tx, exam.id, input.classIds);
    await audit(tx, {
      schoolId, userId: actorId, action: "CREATE", entity: "Exam", entityId: exam.id,
      after: { name: input.name, type: input.type, session: checked.session.name, classes: checked.classes.map((c) => c.nameEn).join(", "), startDate: input.startDate, endDate: input.endDate, subjects },
    });
    return exam.id;
  });
  return { ok: true, id };
}

/** Name, type, dates and classes. A new class gets its subjects copied; a class with marks can't go. */
export async function updateExam(sdb: SchoolDb, schoolId: number, id: number, input: ExamInput, actorId: number): Promise<ExamResult> {
  const before = await getExam(sdb, id);
  if (!before) return fail("form", "notFound");
  if (input.sessionId !== before.sessionId) return fail("sessionId", "sessionFixed");
  const checked = await checkSessionAndClasses(sdb, input);
  if ("error" in checked) return checked.error!;
  const old = before.classes.map((c) => c.id);
  const added = input.classIds.filter((c) => !old.includes(c));
  const removed = old.filter((c) => !input.classIds.includes(c));
  if (before.subjects.some((s) => removed.includes(s.classId) && s.marks > 0)) return fail("classIds", "classHasMarks");

  await sdb.$transaction(async (tx) => {
    await tx.exam.update({
      where: { id },
      data: { name: input.name, type: input.type, startDate: input.startDate ? dateOnly(input.startDate) : null, endDate: input.endDate ? dateOnly(input.endDate) : null },
    });
    if (removed.length) {
      await tx.examSubject.deleteMany({ where: { examId: id, classId: { in: removed } } });
      await tx.examClass.deleteMany({ where: { examId: id, classId: { in: removed } } });
    }
    if (added.length) {
      await tx.examClass.createMany({ data: added.map((classId) => ({ examId: id, classId })) });
      await copySubjects(tx, id, added);
    }
    const names = (ids: number[]) => ids.map((c) => checked.classes.find((x) => x.id === c)?.nameEn ?? before.classes.find((x) => x.id === c)?.nameEn ?? c).join(", ");
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "Exam", entityId: id,
      before: { name: before.name, type: before.type, startDate: before.startDate, endDate: before.endDate, classes: names(old) },
      after: { name: input.name, type: input.type, startDate: input.startDate, endDate: input.endDate, classes: names(input.classIds) },
    });
  });
  return { ok: true, id };
}

/** Only an exam nothing hangs on yet (no marks, no exam-fee invoices, no results). */
export async function deleteExam(sdb: SchoolDb, schoolId: number, id: number, actorId: number): Promise<ExamResult> {
  const e = await getExam(sdb, id);
  if (!e) return fail("form", "notFound");
  if (e.marks > 0 || e._count.invoices > 0 || e._count.resultBatches > 0) return fail("form", "inUse");
  await sdb.$transaction(async (tx) => {
    await tx.examSubject.deleteMany({ where: { examId: id } });
    await tx.examClass.deleteMany({ where: { examId: id } });
    await tx.exam.delete({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "Exam", entityId: id, before: { name: e.name, session: e.session.name } });
  });
  return { ok: true, id };
}

/**
 * Save one class's marks split. A subject with marks entered can't get a part's full marks
 * below the highest mark already given in that part.
 */
export async function saveExamSubjects(sdb: SchoolDb, schoolId: number, examId: number, classId: number, rows: ExamSubjectRow[], actorId: number): Promise<{ ok: true; changed: number } | { ok: false; errors: Record<number, string> }> {
  const current = await sdb.examSubject.findMany({
    where: { examId, classId, id: { in: rows.map((r) => r.id) } },
    select: { id: true, examDate: true, ...SPLIT, subject: { select: { code: true } } },
  });
  if (current.length !== rows.length) return { ok: false, errors: { 0: "changed" } };
  const highest = await sdb.mark.groupBy({ by: ["examSubjectId"], where: { examSubjectId: { in: rows.map((r) => r.id) } }, _max: { written: true, mcq: true, practical: true } });
  const errors: Record<number, string> = {};
  for (const h of highest) {
    const r = rows.find((x) => x.id === h.examSubjectId)!;
    const over = (m: { toNumber(): number } | null, full: number) => m !== null && m.toNumber() > full;
    if (over(h._max.written, r.writtenFull) || over(h._max.mcq, r.mcqFull) || over(h._max.practical, r.practicalFull)) errors[r.id] = "belowEntered";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  let changed = 0;
  await sdb.$transaction(async (tx) => {
    for (const r of rows) {
      const c = current.find((x) => x.id === r.id)!;
      const { id, examDate, ...split } = r;
      const was = { examDate: c.examDate && ymdOf(c.examDate), writtenFull: c.writtenFull, writtenPass: c.writtenPass, mcqFull: c.mcqFull, mcqPass: c.mcqPass, practicalFull: c.practicalFull, practicalPass: c.practicalPass };
      const now = { examDate, ...split };
      if (JSON.stringify(was) === JSON.stringify(now)) continue;
      await tx.examSubject.update({ where: { id }, data: { ...split, examDate: examDate ? dateOnly(examDate) : null } });
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "ExamSubject", entityId: id, before: { subject: c.subject.code, ...was }, after: { subject: c.subject.code, ...now } });
      changed++;
    }
  });
  return { ok: true, changed };
}

/** Bring one class back in line with academic setup: subjects without marks take the setup's split; missing subjects are added. */
export async function resetExamSubjects(sdb: SchoolDb, schoolId: number, examId: number, classId: number, actorId: number) {
  const e = await getExam(sdb, examId);
  if (!e || !e.classes.some((c) => c.id === classId)) return { ok: false as const, error: "notFound" };
  const mine = e.subjects.filter((s) => s.classId === classId);
  let updated = 0;
  let added = 0;
  await sdb.$transaction(async (tx) => {
    const setup = await tx.classSubject.findMany({
      where: { classId, subject: { isActive: true } },
      orderBy: [{ sortOrder: "asc" }, { groupId: "asc" }, { id: "asc" }],
      select: { subjectId: true, ...SPLIT },
    });
    const seen = new Set<number>();
    for (const s of setup) {
      if (seen.has(s.subjectId)) continue;
      seen.add(s.subjectId);
      const { subjectId, ...split } = s;
      const have = mine.find((m) => m.subject.id === subjectId);
      if (!have) {
        await tx.examSubject.create({ data: { examId, classId, subjectId, ...split } });
        added++;
      } else if (have.marks === 0 && (Object.keys(split) as (keyof typeof split)[]).some((k) => have[k] !== split[k])) {
        await tx.examSubject.update({ where: { id: have.id }, data: split });
        updated++;
      }
    }
    added += await addIrregularSubjects(tx, examId, [classId]); // irregular candidates' old-curriculum subjects (T8.8)
    await audit(tx, { schoolId, userId: actorId, action: "RESET", entity: "ExamSubject", entityId: `${examId}:${classId}`, after: { exam: e.name, classId, updated, added } });
  });
  return { ok: true as const, updated, added };
}
