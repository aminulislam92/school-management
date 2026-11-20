// Old-curriculum subjects of irregular board candidates in the school's own exams (T8.8).
// Called inside a transaction whenever an exam gets its subjects (made, a class added, "back
// to setup") and when a candidate is added or edited (every exam of the session with the board
// class). Rules: irregular-schema.ts.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { irregularExtras, readSplit, splitFor } from "./irregular-schema";

type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];
const SPLIT = { writtenFull: true, writtenPass: true, mcqFull: true, mcqPass: true, practicalFull: true, practicalPass: true } as const;

/** Adds the "irregular only" subjects this exam needs for these classes. Returns how many. */
export async function addIrregularSubjects(tx: Tx, examId: number, classIds: readonly number[]): Promise<number> {
  if (classIds.length === 0) return 0;
  const exam = await tx.exam.findUnique({ where: { id: examId }, select: { sessionId: true } });
  if (!exam) return 0;
  const candidates = await tx.enrollment.findMany({
    where: { sessionId: exam.sessionId, classId: { in: [...classIds] }, status: "IRREGULAR", boardCandidate: { allSubjects: false } },
    select: { classId: true, boardCandidate: { select: { subjects: { select: { subjectId: true } } } } },
  });
  const wanted = candidates.map((c) => ({ classId: c.classId, subjectIds: c.boardCandidate?.subjects.map((s) => s.subjectId) ?? [] })).filter((c) => c.subjectIds.length);
  if (wanted.length === 0) return 0;
  const [setup, subjects, existing] = await Promise.all([
    tx.classSubject.findMany({ where: { classId: { in: [...classIds] } }, select: { classId: true, subjectId: true, subject: { select: { paperOfId: true } } } }),
    tx.subject.findMany({ where: { id: { in: [...new Set(wanted.flatMap((w) => w.subjectIds))] } }, select: { id: true, isCombined: true, papers: { select: { id: true }, orderBy: { code: "asc" } } } }),
    tx.examSubject.findMany({ where: { examId }, select: { classId: true, subjectId: true } }),
  ]);
  const papers = new Map(subjects.filter((s) => s.isCombined && s.papers.length).map((s) => [s.id, s.papers.map((p) => p.id)]));
  const plan = irregularExtras(wanted, setup.map((r) => ({ classId: r.classId, subjectId: r.subjectId, paperOfId: r.subject.paperOfId })), papers, existing);
  if (plan.length === 0) return 0;
  const ids = [...new Set(plan.map((p) => p.subjectId))];
  const [own, last] = await Promise.all([
    tx.subject.findMany({ where: { id: { in: ids } }, select: { id: true, oldSplit: true } }),
    tx.examSubject.findMany({ where: { subjectId: { in: ids }, irregularOnly: false }, orderBy: { id: "desc" }, select: { subjectId: true, ...SPLIT } }),
  ]);
  const ownOf = new Map(own.map((s) => [s.id, s.oldSplit]));
  const lastOf = new Map<number, (typeof last)[number]>();
  for (const l of last) if (!lastOf.has(l.subjectId)) lastOf.set(l.subjectId, l);
  await tx.examSubject.createMany({
    data: plan.map((p) => {
      const l = lastOf.get(p.subjectId);
      const split = splitFor(ownOf.get(p.subjectId), l ? readSplit(l) : null);
      return { examId, classId: p.classId, subjectId: p.subjectId, irregularOnly: true, ...split };
    }),
  });
  return plan.length;
}

/** After a candidate of `classId` changed: every exam of the session with that class gets what it needs. */
export async function addIrregularSubjectsToSession(tx: Tx, sessionId: number, classId: number): Promise<number> {
  const exams = await tx.exam.findMany({ where: { sessionId, classes: { some: { classId } } }, select: { id: true } });
  let n = 0;
  for (const e of exams) n += await addIrregularSubjects(tx, e.id, [classId]);
  return n;
}
