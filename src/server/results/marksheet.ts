// What a marksheet shows (US-7.6, T4.10): one student's result, or every student of a result
// batch (optionally one section), from the processed SNAPSHOT (Result.details) — so a printed
// marksheet always matches what was processed, even if marks change later.
// Who: the same people as the review page (batchDetail): the admin, a class teacher for their
// own section. Students and guardians: their own child's, once visible (portal, T5.15).
// Not visible yet (not published, or its time hasn't come) → marked "draft".
import "server-only";
import type { Level } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { fileDataUri } from "@/server/storage/data-uri";
import { isVisible } from "./publish-time";
import { batchDetail, type Reviewer } from "./review";

/** One PDF holds at most this many marksheets (a big class is ~200). */
export const MARKSHEET_LIMIT = 300;

export type MarksheetWhich = { resultId: number } | { batchId: number; sectionId?: number };

/**
 * `checked`: the caller already decided this viewer may see this one result (the portal:
 * their own child's, visible — portal/results.ts), so the staff section check is skipped.
 */
export async function marksheetData(sdb: SchoolDb, user: Reviewer, which: MarksheetWhich, now: Date, { checked = false } = {}) {
  let batchId: number;
  let sectionId: number | undefined;
  let resultId: number | undefined;
  if ("resultId" in which) {
    const r = await sdb.result.findUnique({ where: { id: which.resultId }, select: { batchId: true, enrollment: { select: { sectionId: true } } } });
    if (!r) return null;
    ({ batchId } = r);
    sectionId = r.enrollment.sectionId;
    resultId = which.resultId;
  } else {
    ({ batchId, sectionId } = which);
  }
  const d = await batchDetail(sdb, checked ? { id: user.id, roles: ["ADMIN"] } : user, batchId, sectionId);
  if (!d) return null;
  const results = (resultId ? d.results.filter((r) => r.id === resultId) : d.results)
    .slice()
    .sort((a, b) => a.enrollment.section.name.localeCompare(b.enrollment.section.name) || a.enrollment.roll - b.enrollment.roll)
    .slice(0, MARKSHEET_LIMIT);
  if (results.length === 0) return null;

  const [school, cls, people, scale] = await Promise.all([
    // sdb limits School to this school's own row.
    sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true } }),
    sdb.schoolClass.findUniqueOrThrow({ where: { id: d.batch.classId }, select: { level: true } }),
    sdb.enrollment.findMany({
      where: { id: { in: results.map((r) => r.enrollment.id) } },
      select: {
        id: true, group: { select: { nameBn: true, nameEn: true } },
        student: { select: { fatherName: true, motherName: true, guardians: { where: { relation: { in: ["FATHER", "MOTHER"] } }, select: { relation: true, guardian: { select: { name: true } } } } } },
      },
    }),
    gradeTable(sdb, d.batch.sessionId, d.batch.classId),
  ]);
  const [logo, signature] = await Promise.all([fileDataUri(school.logoUrl), fileDataUri(school.signatureUrl)]);
  const byId = new Map(people.map((p) => [p.id, p]));

  return {
    school: {
      nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, phone: school.phone,
      address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "),
      logo, signature,
    },
    batch: {
      id: d.batch.id, kind: d.batch.kind, session: d.batch.session.name, class: d.batch.class, level: cls.level as Level,
      exam: d.batch.exam?.name ?? null, publishedAt: d.batch.publishedAt, draft: !isVisible(d.batch, now),
    },
    weights: d.weights, // weighted final: one column per exam
    scale,
    students: results.map((r) => {
      const p = byId.get(r.enrollment.id);
      const guardian = (rel: "FATHER" | "MOTHER") => p?.student.guardians.find((g) => g.relation === rel)?.guardian.name ?? null;
      return {
        resultId: r.id,
        studentCode: r.enrollment.student.studentCode, nameBn: r.enrollment.student.nameBn, nameEn: r.enrollment.student.nameEn,
        // the names kept on the student first (given on the form or the list), else the parent guardian's
        father: p?.student.fatherName ?? guardian("FATHER"), mother: p?.student.motherName ?? guardian("MOTHER"),
        section: r.enrollment.section.name, roll: r.enrollment.roll, group: p?.group ?? null,
        gpa: r.gpa, letter: r.letterGrade || "F", graded: r.details.graded, passed: r.isPassed, total: r.totalMarks, fullMarks: r.details.fullMarks,
        failedSubjects: r.failedSubjects, merit: r.meritPosition, sectionMerit: r.details.sectionPosition,
        subjects: r.details.subjects.map((s) => ({
          code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, fourth: s.kind === "FOURTH",
          full: s.full, obtained: s.obtained, letter: s.letter ?? "F", point: s.point ?? 0, failed: s.failed, absent: s.absent, missing: s.missing,
          // weighted: what the student got in each exam (all papers together), or why not
          perExam: d.weights?.map((w) => {
            const papers = s.perExam?.[String(w.examId)] ?? [];
            const leftOut = s.leftOut?.includes(w.examId) ?? false;
            const absent = papers.some((x) => x.absent);
            return { examId: w.examId, obtained: papers.reduce((t, x) => t + x.obtained, 0), full: papers.reduce((t, x) => t + x.full, 0), absent, leftOut, missing: !leftOut && papers.some((x) => x.missing) };
          }) ?? null,
        })),
      };
    }),
  };
}
export type MarksheetData = NonNullable<Awaited<ReturnType<typeof marksheetData>>>;

/** The grade scale the class uses (same choice as processing), for the little grade table. */
async function gradeTable(sdb: SchoolDb, sessionId: number, classId: number) {
  const [config, cls] = await Promise.all([
    sdb.resultConfig.findUnique({ where: { sessionId_classId: { sessionId, classId } }, select: { gradeScaleId: true } }),
    sdb.schoolClass.findUnique({ where: { id: classId }, select: { level: true } }),
  ]);
  const scale = await sdb.gradeScale.findFirst({
    where: config ? { id: config.gradeScaleId } : { OR: [{ level: (cls?.level ?? null) as Level | null }, { level: null }] },
    orderBy: [{ isDefault: "desc" }, { id: "asc" }],
    select: { items: { orderBy: { minPercent: "desc" }, select: { minPercent: true, maxPercent: true, letter: true, point: true } } },
  });
  return (scale?.items ?? []).map((i) => ({ min: i.minPercent.toNumber(), max: i.maxPercent.toNumber(), letter: i.letter, point: i.point.toNumber() }));
}
