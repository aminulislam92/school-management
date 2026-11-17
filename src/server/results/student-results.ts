// One student's results over the years, for the profile's "Results" tab (US-7.6, T4.14).
// From the processed snapshots (Result.details), newest session first; within a session the
// exams in the order they were held, the final result last.
// Results that aren't visible yet (not published, or the time hasn't come) only for staff
// who may review results (`withDrafts`); everyone else sees published ones only.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { isVisible, publishState } from "./publish-time";
import type { ResultDetails } from "./review";

export async function studentResults(sdb: SchoolDb, studentId: number, now: Date, { withDrafts = false } = {}) {
  const rows = await sdb.result.findMany({
    where: { enrollment: { studentId }, batch: { status: { not: "DRAFT" } } },
    select: {
      id: true, gpa: true, letterGrade: true, isPassed: true, totalMarks: true, failedSubjects: true, meritPosition: true, details: true,
      enrollment: { select: { id: true, roll: true, section: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } } } },
      batch: {
        select: {
          id: true, kind: true, status: true, publishedAt: true,
          session: { select: { id: true, name: true, startDate: true } },
          exam: { select: { name: true, startDate: true } },
        },
      },
    },
  });
  const shown = rows.filter((r) => withDrafts || isVisible(r.batch, now));
  // the teacher's remark on each result (kept apart from the snapshot, review.ts)
  const remarks = shown.length === 0 ? [] : await sdb.resultRemark.findMany({
    where: { OR: shown.map((r) => ({ batchId: r.batch.id, enrollmentId: r.enrollment.id })) },
    select: { batchId: true, enrollmentId: true, text: true },
  });
  const remarkOf = (r: (typeof rows)[number]) => remarks.find((x) => x.batchId === r.batch.id && x.enrollmentId === r.enrollment.id)?.text ?? null;
  type Item = ReturnType<typeof item>;
  const sessions = new Map<number, { id: number; name: string; start: Date; class: { nameBn: string; nameEn: string }; section: string; roll: number; results: Item[] }>();
  function item(r: (typeof rows)[number]) {
    const d = r.details as unknown as ResultDetails;
    return {
      resultId: r.id, batchId: r.batch.id, kind: r.batch.kind, exam: r.batch.exam?.name ?? null, examStart: r.batch.exam?.startDate ?? null,
      state: publishState(r.batch, now), visible: isVisible(r.batch, now), publishedAt: r.batch.publishedAt,
      gpa: r.gpa.toNumber(), graded: d.graded, letter: r.letterGrade || "—", passed: r.isPassed, total: r.totalMarks.toNumber(), fullMarks: d.fullMarks,
      failedSubjects: r.failedSubjects, merit: r.meritPosition, sectionMerit: d.sectionPosition, remark: remarkOf(r),
      subjects: d.subjects.map((s) => ({ key: s.key, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, fourth: s.kind === "FOURTH", extra: s.kind === "EXTRA", obtained: s.obtained, full: s.full, letter: s.letter ?? "—", failed: s.failed, absent: s.absent, missing: s.missing })),
    };
  }
  for (const r of shown) {
    const s = sessions.get(r.batch.session.id) ?? { id: r.batch.session.id, name: r.batch.session.name, start: r.batch.session.startDate, class: r.enrollment.class, section: r.enrollment.section.name, roll: r.enrollment.roll, results: [] as Item[] };
    s.results.push(item(r));
    sessions.set(r.batch.session.id, s);
  }
  const order = (x: Item) => (x.kind === "FINAL" ? Infinity : (x.examStart?.getTime() ?? 0));
  return [...sessions.values()]
    .sort((a, b) => +b.start - +a.start)
    .map((s) => ({ ...s, results: s.results.sort((a, b) => order(a) - order(b) || a.resultId - b.resultId) }));
}
export type StudentResults = Awaited<ReturnType<typeof studentResults>>;
