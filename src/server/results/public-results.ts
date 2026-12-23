// The website's result search (/results) — what it may find, from the database.
// Only results that are visible now (published, their time come: publish-time.ts) and left on the
// website by the office (ResultBatch.onWebsite), and only while the school's search is on
// (SchoolWebsite.showResults). A wrong roll and a wrong date of birth get the same answer, so the
// page never tells whether a roll exists. Never shows parents, phone or address.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { ymdOf } from "@/lib/dates";
import type { ResultDetails } from "./review";
import type { LookupInput } from "./public-results-rules";

export type PublicResultsSettings = { on: boolean; needDob: boolean; showMarks: boolean };

/** The school's switches; no website row yet = the search is off. */
export async function publicResultsSettings(sdb: SchoolDb): Promise<PublicResultsSettings> {
  const w = await sdb.schoolWebsite.findFirst({ select: { showResults: true, resultsNeedDob: true, resultsShowMarks: true } });
  return { on: w?.showResults ?? false, needDob: w?.resultsNeedDob ?? true, showMarks: w?.resultsShowMarks ?? false };
}

const visibleNow = (now: Date) => ({ status: "PUBLISHED" as const, publishedAt: { lte: now }, onWebsite: true });

/** The results a visitor may pick from (newest first), each with the sections that have results. */
export async function publicResultChoices(sdb: SchoolDb, now: Date) {
  const batches = await sdb.resultBatch.findMany({
    where: { ...visibleNow(now), results: { some: {} } },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: 40,
    select: {
      id: true, kind: true, session: { select: { name: true } }, exam: { select: { name: true } },
      class: { select: { nameBn: true, nameEn: true, order: true } },
    },
  });
  const sections = batches.length
    ? await sdb.result.findMany({
        where: { batchId: { in: batches.map((b) => b.id) } },
        distinct: ["batchId", "enrollmentId"],
        select: { batchId: true, enrollment: { select: { section: { select: { id: true, name: true } } } } },
      })
    : [];
  return batches.map((b) => {
    const own = new Map<number, string>();
    for (const s of sections) if (s.batchId === b.id) own.set(s.enrollment.section.id, s.enrollment.section.name);
    return {
      id: b.id, kind: b.kind, session: b.session.name, exam: b.exam?.name ?? null, class: { nameBn: b.class.nameBn, nameEn: b.class.nameEn },
      sections: [...own].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name)),
    };
  });
}
export type PublicResultChoice = Awaited<ReturnType<typeof publicResultChoices>>[number];

/**
 * The one result for this roll (and section, and date of birth), or why not.
 * "section": the roll is in more than one section of the class — pick the section.
 */
export async function findPublicResult(sdb: SchoolDb, input: LookupInput, settings: PublicResultsSettings, now: Date) {
  const batch = await sdb.resultBatch.findFirst({
    where: { id: input.batchId, ...visibleNow(now) },
    select: { id: true, kind: true, publishedAt: true, session: { select: { name: true } }, exam: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } } },
  });
  if (!batch) return { ok: false as const, error: "notFound" as const };
  const rows = await sdb.result.findMany({
    where: { batchId: batch.id, enrollment: { roll: input.roll, ...(input.sectionId ? { sectionId: input.sectionId } : {}) } },
    take: 5,
    select: {
      id: true, gpa: true, letterGrade: true, isPassed: true, totalMarks: true, failedSubjects: true, meritPosition: true, details: true,
      enrollment: {
        select: {
          roll: true, section: { select: { name: true } }, group: { select: { nameBn: true, nameEn: true } },
          student: { select: { studentCode: true, nameBn: true, nameEn: true, dateOfBirth: true } },
        },
      },
    },
  });
  if (rows.length > 1) return { ok: false as const, error: "section" as const };
  const r = rows[0];
  if (!r || (settings.needDob && ymdOf(r.enrollment.student.dateOfBirth) !== input.dob)) return { ok: false as const, error: "notFound" as const };
  await sdb.resultBatch.update({ where: { id: batch.id }, data: { webLookups: { increment: 1 } } });

  const d = r.details as unknown as ResultDetails;
  const marks = settings.showMarks;
  return {
    ok: true as const,
    result: {
      resultId: r.id,
      exam: { kind: batch.kind, name: batch.exam?.name ?? null, session: batch.session.name, class: batch.class, publishedAt: batch.publishedAt },
      student: {
        nameBn: r.enrollment.student.nameBn, nameEn: r.enrollment.student.nameEn, studentCode: r.enrollment.student.studentCode,
        section: r.enrollment.section.name, roll: r.enrollment.roll, group: r.enrollment.group,
      },
      graded: d.graded, gpa: r.gpa.toNumber(), letter: r.letterGrade || "—", passed: r.isPassed, failedSubjects: r.failedSubjects,
      merit: d.irregular ? null : r.meritPosition, sectionMerit: d.irregular ? null : d.sectionPosition,
      total: marks ? r.totalMarks.toNumber() : null, fullMarks: marks ? d.fullMarks : null,
      subjects: d.subjects.map((s) => ({
        code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, extra: s.kind === "EXTRA", fourth: s.kind === "FOURTH",
        letter: s.letter ?? "—", point: s.point, failed: s.failed, absent: s.absent, missing: s.missing,
        obtained: marks ? s.obtained : null, full: marks ? s.full : null,
      })),
    },
  };
}
export type PublicResult = Extract<Awaited<ReturnType<typeof findPublicResult>>, { ok: true }>["result"];

/**
 * For the home page: results published on the website in the last 30 days (at most 3, newest
 * first), while the school's search is on. Nothing when it is off.
 */
export async function recentPublicResults(sdb: SchoolDb, now: Date) {
  const s = await publicResultsSettings(sdb);
  if (!s.on) return [];
  const rows = await sdb.resultBatch.findMany({
    where: { ...visibleNow(now), publishedAt: { lte: now, gte: new Date(now.getTime() - 30 * 24 * 3600_000) }, results: { some: {} } },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: 3,
    select: { id: true, kind: true, publishedAt: true, session: { select: { name: true } }, exam: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } } },
  });
  return rows.map((r) => ({ id: r.id, kind: r.kind, publishedAt: r.publishedAt!, session: r.session.name, exam: r.exam?.name ?? null, class: r.class }));
}

/** For the marksheet link: this result, if the website may still show it now (and marks are on). */
export async function publicMarksheetAllowed(sdb: SchoolDb, resultId: number, now: Date): Promise<boolean> {
  const s = await publicResultsSettings(sdb);
  if (!s.on || !s.showMarks) return false;
  const r = await sdb.result.findFirst({ where: { id: resultId, batch: visibleNow(now) }, select: { id: true } });
  return !!r;
}
