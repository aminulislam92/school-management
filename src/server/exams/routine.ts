// The exam routine (T9.2). Always called with `sdb`. Rules: services/exam-routine.ts.
//   examRoutine        the grid of one exam (subjects "in the routine", T9.1), the warnings, and
//                      per subject what every class has now (for the "one subject, every class" form)
//   saveExamSitting    the exam's usual sitting ("10:00"–"13:00")
//   saveRoutine        dates and own sittings, per subject across the classes
//   childExamRoutines  for the portal: the chosen child's coming exams, only the subjects they sit
import "server-only";
import { addDays, dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import { ONLY_SELECT, onlySubjects } from "@/server/board/sitting";
import type { SchoolDb } from "@/server/db/school-db";
import { offDays } from "@/server/school/off-days";
import { buildRoutine, type RoutineChange, type SubjectWho } from "@/server/services/exam-routine";
import { readSits } from "@/server/services/exam-rules";
import { sitsSubject } from "@/server/services/marks";

/** Who sits a paper, from the exam's copy of the class setup (T9.1): for the clash warning. */
function whoSits(sits: ReturnType<typeof readSits>, religion: string | null): SubjectWho | undefined {
  if (!sits?.length) return undefined;
  return {
    religion: sits.every((r) => r.type === "RELIGION") ? religion : null,
    groups: sits.every((r) => r.groupId !== null) ? sits.map((r) => r.groupId!) : null,
    optional: sits.every((r) => r.type === "OPTIONAL"),
  };
}

export async function examRoutine(sdb: SchoolDb, examId: number) {
  const e = await sdb.exam.findUnique({
    where: { id: examId },
    select: {
      id: true, name: true, startDate: true, endDate: true, startTime: true, endTime: true,
      session: { select: { name: true } },
      classes: { orderBy: { class: { order: "asc" } }, select: { class: { select: { id: true, nameBn: true, nameEn: true } } } },
      subjects: {
        where: { inRoutine: true },
        orderBy: [{ subject: { code: "asc" } }],
        select: { id: true, classId: true, subjectId: true, examDate: true, startTime: true, endTime: true, irregularOnly: true, sits: true, subject: { select: { code: true, nameBn: true, nameEn: true, religion: true } } },
      },
    },
  });
  if (!e) return null;
  const exam = { startDate: e.startDate && ymdOf(e.startDate), endDate: e.endDate && ymdOf(e.endDate), startTime: e.startTime, endTime: e.endTime };
  const subjects = e.subjects.map((s) => ({
    id: s.id, classId: s.classId, subjectId: s.subjectId, code: s.subject.code, nameBn: s.subject.nameBn, nameEn: s.subject.nameEn,
    examDate: s.examDate && ymdOf(s.examDate), startTime: s.startTime, endTime: s.endTime, irregularOnly: s.irregularOnly,
    who: whoSits(readSits(s.sits), s.subject.religion),
  }));
  const days = [exam.startDate, exam.endDate, ...subjects.map((s) => s.examDate)].filter((d): d is string => !!d).sort();
  const off = days.length ? await offDays(sdb, days[0], days.at(-1)!) : new Map<string, never>();
  const classes = e.classes.map((c) => c.class);
  const routine = buildRoutine(exam, classes.map((c) => c.id), subjects, off);
  // one line per subject: its classes, and the date / sitting they share (or "they differ")
  const bySubject = new Map<number, { subjectId: number; code: string; nameBn: string; nameEn: string; classIds: number[]; date: string | null; mixedDate: boolean; start: string | null; end: string | null; mixedTime: boolean }>();
  for (const s of subjects) {
    const had = bySubject.get(s.subjectId);
    if (!had) {
      bySubject.set(s.subjectId, { subjectId: s.subjectId, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, classIds: [s.classId], date: s.examDate, mixedDate: false, start: s.startTime, end: s.endTime, mixedTime: false });
      continue;
    }
    had.classIds.push(s.classId);
    if (had.date !== s.examDate) had.mixedDate = true;
    if (had.start !== s.startTime || had.end !== s.endTime) had.mixedTime = true;
  }
  return {
    exam: { id: e.id, name: e.name, session: e.session.name, ...exam },
    classes,
    routine,
    off: Object.fromEntries(off),
    subjects: [...bySubject.values()].sort((a, b) => a.code.localeCompare(b.code)),
  };
}
export type ExamRoutine = NonNullable<Awaited<ReturnType<typeof examRoutine>>>;

/** The exam's usual sitting (null = none). */
export async function saveExamSitting(sdb: SchoolDb, schoolId: number, examId: number, sitting: { start: string; end: string } | null, actorId: number): Promise<{ ok: true; changed: boolean } | { ok: false; error: string }> {
  const e = await sdb.exam.findUnique({ where: { id: examId }, select: { startTime: true, endTime: true, name: true } });
  if (!e) return { ok: false, error: "notFound" };
  const next = { startTime: sitting?.start ?? null, endTime: sitting?.end ?? null };
  if (e.startTime === next.startTime && e.endTime === next.endTime) return { ok: true, changed: false };
  await sdb.$transaction(async (tx) => {
    await tx.exam.update({ where: { id: examId }, data: next });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Exam", entityId: `${examId} ${e.name}`, before: { startTime: e.startTime, endTime: e.endTime }, after: next });
  });
  return { ok: true, changed: true };
}

/** Dates and own sittings, one subject at a time across every class of the exam that has it in the routine. */
export async function saveRoutine(sdb: SchoolDb, schoolId: number, examId: number, changes: readonly RoutineChange[], actorId: number): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  const e = await sdb.exam.findUnique({ where: { id: examId }, select: { name: true } });
  if (!e) return { ok: false, error: "notFound" };
  const rows = await sdb.examSubject.findMany({
    where: { examId, inRoutine: true, subjectId: { in: changes.map((c) => c.subjectId) } },
    select: { id: true, subjectId: true, examDate: true, startTime: true, endTime: true, class: { select: { nameEn: true } }, subject: { select: { code: true } } },
  });
  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  const updates: { id: number; data: { examDate?: Date | null; startTime?: string | null; endTime?: string | null } }[] = [];
  const show = (d: string | null, s: string | null, t: string | null) => `${d ?? "—"}${s ? ` ${s}–${t}` : ""}`;
  for (const r of rows) {
    const c = changes.find((x) => x.subjectId === r.subjectId)!;
    const was = { date: r.examDate && ymdOf(r.examDate), start: r.startTime, end: r.endTime };
    const now = {
      date: c.date === "keep" ? was.date : c.date,
      start: c.sitting === "keep" ? was.start : (c.sitting?.start ?? null),
      end: c.sitting === "keep" ? was.end : (c.sitting?.end ?? null),
    };
    if (now.date === was.date && now.start === was.start && now.end === was.end) continue;
    updates.push({ id: r.id, data: { examDate: now.date ? dateOnly(now.date) : null, startTime: now.start, endTime: now.end } });
    const label = `${r.subject.code} ${r.class.nameEn}`;
    before[label] = show(was.date, was.start, was.end);
    after[label] = show(now.date, now.start, now.end);
  }
  if (updates.length === 0) return { ok: true, changed: 0 };
  await sdb.$transaction(async (tx) => {
    for (const u of updates) await tx.examSubject.update({ where: { id: u.id }, data: u.data });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "ExamSubject", entityId: `${examId} ${e.name} routine`, before, after });
  });
  return { ok: true, changed: updates.length };
}

/**
 * The portal: the chosen child's exams of this session that aren't over (a dated subject today or
 * later, or the last day still to come), each with only the subjects they sit, by date.
 */
export async function childExamRoutines(sdb: SchoolDb, enrollmentId: number, today: string) {
  const en = await sdb.enrollment.findUnique({
    where: { id: enrollmentId },
    select: { id: true, sessionId: true, classId: true, groupId: true, optionalSubjectId: true, status: true, ...ONLY_SELECT, electives: { select: { subjectId: true } }, student: { select: { religion: true } } },
  });
  if (!en) return [];
  const from = dateOnly(addDays(today, -1));
  const exams = await sdb.exam.findMany({
    where: { sessionId: en.sessionId, classes: { some: { classId: en.classId } }, OR: [{ endDate: { gte: from } }, { subjects: { some: { classId: en.classId, inRoutine: true, examDate: { gte: from } } } }] },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true, startDate: true, endDate: true, startTime: true, endTime: true,
      subjects: {
        where: { classId: en.classId, inRoutine: true },
        select: { examDate: true, startTime: true, endTime: true, irregularOnly: true, sits: true, subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOfId: true, religion: true } } },
      },
    },
  });
  const setup = await sdb.classSubject.findMany({ where: { classId: en.classId }, select: { subjectId: true, type: true, groupId: true } });
  const info = { groupId: en.groupId, religion: en.student.religion, electives: en.electives.map((x) => x.subjectId), optionalSubjectId: en.optionalSubjectId, only: onlySubjects(en) };
  return exams
    .map((x) => ({
      id: x.id, name: x.name, startDate: x.startDate && ymdOf(x.startDate), endDate: x.endDate && ymdOf(x.endDate),
      items: x.subjects
        .filter((s) => sitsSubject({ ...s.subject, irregularOnly: s.irregularOnly }, readSits(s.sits) ?? setup.filter((r) => r.subjectId === s.subject.id), info))
        .map((s) => ({ date: s.examDate && ymdOf(s.examDate), start: s.startTime ?? x.startTime, end: s.endTime ?? x.endTime, code: s.subject.code, nameBn: s.subject.nameBn, nameEn: s.subject.nameEn }))
        .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || (a.start ?? "").localeCompare(b.start ?? "") || a.code.localeCompare(b.code)),
    }))
    .filter((x) => x.items.some((i) => i.date));
}
