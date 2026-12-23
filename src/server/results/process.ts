// Processing results (ADMIN, US-7.5 / 7.6): turn the marks into a snapshot of results.
//   kind EXAM   one exam's result (e.g. the half-yearly), on the class's grade scale
//   kind FINAL  the year-end result by the class's result rules (one exam or weighted)
// For every studying student of the class: the subjects they sit (group, religion, electives),
// their 4th subject, the papers of two-paper subjects together → services/gpa.ts or
// services/weighted-result.ts → GPA; then the merit list (services/merit.ts).
// The results are a SNAPSHOT (ResultBatch + Result, with every subject in `details`): changing a
// mark later doesn't change a result until it is processed again. A published batch can't be
// processed again (unpublish first, T4.9). Marks still to be entered are listed first; the admin
// can process anyway (those count as missing → F).
// A compulsory subject the school doesn't count (ClassSubject.countsInResult off, T4.21) goes in
// as EXTRA: its own grade, outside GPA, pass/fail, total and merit; its missing marks don't block.
// T9.1: each exam keeps its own copy of who sits a subject and whether it counts (ExamSubject.sits);
// a subject with no marks in an exam isn't in that exam; optional marks left blank → the student
// doesn't have that paper in that exam (a weighted result uses the other exams), and never counts.
// Also in the snapshot (T4.20): the school's rounding of fractional marks (services/gpa.ts), the
// class's highest marks in each subject (regular students), and each student's attendance in the
// session up to the exam's last day (a final result: up to today) — for the marksheet.
import "server-only";
import { Prisma, type Level } from "@prisma/client";
import { audit } from "@/server/audit";
import { sessionTypeOf } from "@/server/academic/teachers";
import type { SchoolDb } from "@/server/db/school-db";
import { gpaResult, paperMarks, type GpaResult, type GradeBand, type MarksRounding, type PaperInput, type SubjectInput } from "@/server/services/gpa";
import { tally } from "@/server/services/attendance";
import { hasReligionSubject, sitsSubject } from "@/server/services/marks";
import { highestMarks, meritPlaces } from "@/server/services/merit";
import { ONLY_SELECT, onlySubjects, SITTING_WHERE } from "@/server/board/sitting";
import { countsFor, readSits } from "@/server/services/exam-rules";
import { checkWeights, weightedGpa, type ExamWeight, type WeightedSubjectInput } from "@/server/services/weighted-result";
import { scaleForClass } from "./scales";

export type ProcessTarget = { sessionId: number; classId: number; kind: "EXAM" | "FINAL"; examId?: number };
const SPLIT = { writtenFull: true, writtenPass: true, mcqFull: true, mcqPass: true, practicalFull: true, practicalPass: true } as const;
const num = (d: Prisma.Decimal | null) => (d === null ? null : d.toNumber());

type Plan =
  | { ok: true; method: "EXAM" | "FINAL_ONLY" | "WEIGHTED"; examIds: number[]; weights: ExamWeight[]; scale: GradeBand[]; scaleName: string; examNames: Record<number, string> }
  | { ok: false; error: string };

/** Which exams, weights and scale a target uses. */
async function plan(sdb: SchoolDb, t: ProcessTarget): Promise<Plan> {
  const [session, cls] = await Promise.all([
    sdb.academicSession.findUnique({ where: { id: t.sessionId }, select: { type: true } }),
    sdb.schoolClass.findUnique({ where: { id: t.classId }, select: { level: true } }),
  ]);
  if (!session || !cls || sessionTypeOf(cls.level as Level) !== session.type) return { ok: false, error: "class" };
  const config = await sdb.resultConfig.findUnique({
    where: { sessionId_classId: { sessionId: t.sessionId, classId: t.classId } },
    select: { method: true, finalExamId: true, weights: { select: { examId: true, weightPercent: true } } },
  });
  // the config's scale, else the class level's default … (scales.ts); no bands = comment-only
  const scaleRow = await scaleForClass(sdb, t.sessionId, t.classId);
  if (!scaleRow) return { ok: false, error: "scale" };
  const scale: GradeBand[] = scaleRow.bands;

  let method: "EXAM" | "FINAL_ONLY" | "WEIGHTED";
  let examIds: number[];
  let weights: ExamWeight[] = [];
  if (t.kind === "EXAM") {
    if (!t.examId) return { ok: false, error: "exam" };
    method = "EXAM";
    examIds = [t.examId];
  } else {
    if (!config) return { ok: false, error: "noConfig" };
    method = config.method;
    if (config.method === "FINAL_ONLY") {
      if (!config.finalExamId) return { ok: false, error: "noConfig" };
      examIds = [config.finalExamId];
    } else {
      weights = config.weights.map((w) => ({ examId: w.examId, weight: w.weightPercent.toNumber() }));
      if (!checkWeights(weights).ok) return { ok: false, error: "weights" };
      examIds = weights.map((w) => w.examId);
    }
  }
  const exams = await sdb.exam.findMany({ where: { id: { in: examIds }, sessionId: t.sessionId, classes: { some: { classId: t.classId } } }, select: { id: true, name: true } });
  if (exams.length !== examIds.length) return { ok: false, error: "exam" };
  return { ok: true, method, examIds, weights, scale, scaleName: scaleRow.name, examNames: Object.fromEntries(exams.map((e) => [e.id, e.name])) };
}

/** Everything needed: students, the exams' subjects, the marks, the class's subject setup. */
async function load(sdb: SchoolDb, t: ProcessTarget, examIds: number[]) {
  const [enrollments, examSubjects, setup] = await Promise.all([
    sdb.enrollment.findMany({
      // the studying students and the irregular board candidates (only their own subjects, no merit place)
      where: { sessionId: t.sessionId, classId: t.classId, ...SITTING_WHERE },
      orderBy: [{ section: { name: "asc" } }, { roll: "asc" }],
      select: {
        id: true, roll: true, sectionId: true, groupId: true, optionalSubjectId: true, status: true, ...ONLY_SELECT,
        section: { select: { name: true } },
        electives: { select: { subjectId: true } },
        student: { select: { studentCode: true, nameBn: true, nameEn: true, religion: true } },
      },
    }),
    sdb.examSubject.findMany({
      // T9.1: a subject with no marks in an exam isn't in that exam's result
      where: { examId: { in: examIds }, classId: t.classId, marksMode: { not: "NONE" } },
      select: { id: true, examId: true, irregularOnly: true, sits: true, marksMode: true, ...SPLIT, subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOfId: true, religion: true, paperOf: { select: { code: true, nameBn: true, nameEn: true } } } } },
    }),
    sdb.classSubject.findMany({ where: { classId: t.classId }, select: { subjectId: true, type: true, groupId: true, sortOrder: true, countsInResult: true, subject: { select: { religion: true } } } }),
  ]);
  const marks = await sdb.mark.findMany({
    where: { examSubjectId: { in: examSubjects.map((s) => s.id) }, enrollmentId: { in: enrollments.map((e) => e.id) } },
    select: { examSubjectId: true, enrollmentId: true, written: true, mcq: true, practical: true, isAbsent: true },
  });
  // in the order of the exams (the last one's rules win where they differ, e.g. "counts")
  examSubjects.sort((a, b) => examIds.indexOf(a.examId) - examIds.indexOf(b.examId) || a.id - b.id);
  return { enrollments, examSubjects, setup, marks };
}

type Loaded = Awaited<ReturnType<typeof load>>;
type Student = Loaded["enrollments"][number];
type ExamSubject = Loaded["examSubjects"][number];

/** The subjects one student sits, as papers grouped by subject (two-paper subjects under their parent). */
function studentSubjects(s: Student, d: Loaded) {
  const markOf = new Map(d.marks.filter((m) => m.enrollmentId === s.id).map((m) => [m.examSubjectId, m]));
  const info = { groupId: s.groupId, religion: s.student.religion, electives: s.electives.map((e) => e.subjectId), optionalSubjectId: s.optionalSubjectId, only: onlySubjects(s) };
  // who sits it and whether it counts: the exam's own copy (T9.1), else (older rows) the class's setup
  const rowsOf = (es: ExamSubject) => readSits(es.sits) ?? d.setup.filter((r) => r.subjectId === es.subject.id).map((r) => ({ type: r.type, groupId: r.groupId, counts: r.countsInResult }));
  const sits = (es: ExamSubject) => sitsSubject({ ...es.subject, irregularOnly: es.irregularOnly }, rowsOf(es), info);
  const order = (subjectId: number) => Math.min(...d.setup.filter((r) => r.subjectId === subjectId).map((r) => r.sortOrder), 9999);
  // a subject counts unless the setup for this student's group leaves it out (T4.21); optional
  // marks never count (T9.1)
  const counts = (es: ExamSubject) => es.marksMode === "REQUIRED" && countsFor(rowsOf(es), s.groupId);
  const groups = new Map<number, { key: number; code: string; nameBn: string; nameEn: string; fourth: boolean; counts: boolean; order: number; papers: Map<number, Map<number, ExamSubject>> }>();
  for (const es of d.examSubjects) {
    if (!sits(es)) continue;
    // optional marks left blank: this student doesn't have the paper in that exam (T9.1)
    if (es.marksMode === "OPTIONAL" && !markOf.has(es.id)) continue;
    const key = es.subject.paperOfId ?? es.subject.id;
    const head = es.subject.paperOf ?? es.subject;
    const g = groups.get(key) ?? { key, code: head.code, nameBn: head.nameBn, nameEn: head.nameEn, fourth: s.optionalSubjectId === key || s.optionalSubjectId === es.subject.id, counts: counts(es), order: order(es.subject.id), papers: new Map() };
    g.counts = counts(es); // the later exam's rule
    const byExam = g.papers.get(es.subject.id) ?? new Map<number, ExamSubject>();
    byExam.set(es.examId, es);
    g.papers.set(es.subject.id, byExam);
    groups.set(key, g);
  }
  const paperInput = (es: ExamSubject): PaperInput => {
    const m = markOf.get(es.id);
    const { writtenFull, writtenPass, mcqFull, mcqPass, practicalFull, practicalPass } = es;
    return {
      split: { writtenFull, writtenPass, mcqFull, mcqPass, practicalFull, practicalPass },
      marks: m ? { written: num(m.written), mcq: num(m.mcq), practical: num(m.practical), absent: m.isAbsent } : null,
    };
  };
  return { groups: [...groups.values()].sort((a, b) => a.order - b.order || a.code.localeCompare(b.code)), paperInput };
}

export type Readiness = {
  students: number;
  /** `extra`: a subject the school doesn't count — its missing marks don't block processing */
  missing: { examId: number; examSubjectId: number; subjectCode: string; subjectNameBn: string; subjectNameEn: string; count: number; extra: boolean }[];
  /** students whose religion has no religion subject in the class: their result would have one subject fewer */
  noReligion: { studentCode: string; nameBn: string; nameEn: string; section: string; roll: number; religion: string }[];
};

/** Before processing: who still has no marks, per exam subject. */
export async function processReadiness(sdb: SchoolDb, t: ProcessTarget): Promise<({ ok: true } & Readiness & { method: string; examNames: Record<number, string> }) | { ok: false; error: string }> {
  const p = await plan(sdb, t);
  if (!p.ok) return p;
  const d = await load(sdb, t, p.examIds);
  const count = new Map<number, number>();
  const extra = new Set<number>();
  for (const s of d.enrollments) {
    const { groups, paperInput } = studentSubjects(s, d);
    for (const g of groups) {
      for (const byExam of g.papers.values()) {
        for (const es of byExam.values()) {
          if (paperInput(es).marks !== null) continue;
          count.set(es.id, (count.get(es.id) ?? 0) + 1);
          if (!g.counts && !g.fourth) extra.add(es.id);
        }
      }
    }
  }
  const religionSetup = d.setup.map((r) => ({ type: r.type, groupId: r.groupId, religion: r.subject.religion }));
  const noReligion = d.enrollments
    .filter((s) => !onlySubjects(s))
    .filter((s) => hasReligionSubject(religionSetup, { groupId: s.groupId, religion: s.student.religion }) === false)
    .map((s) => ({ studentCode: s.student.studentCode, nameBn: s.student.nameBn, nameEn: s.student.nameEn, section: s.section.name, roll: s.roll, religion: s.student.religion }));
  const missing = d.examSubjects
    .filter((es) => count.has(es.id))
    .map((es) => ({ examId: es.examId, examSubjectId: es.id, subjectCode: es.subject.code, subjectNameBn: es.subject.nameBn, subjectNameEn: es.subject.nameEn, count: count.get(es.id)!, extra: extra.has(es.id) }))
    .sort((a, b) => a.examId - b.examId || a.subjectCode.localeCompare(b.subjectCode));
  return { ok: true, students: d.enrollments.length, missing, noReligion, method: p.method, examNames: p.examNames };
}

export type ProcessResult = { ok: true; batchId: number; students: number; passed: number; missing: number } | { ok: false; error: string; missing?: number };

export async function processResults(sdb: SchoolDb, schoolId: number, t: ProcessTarget, actorId: number, { allowMissing = false } = {}): Promise<ProcessResult> {
  const p = await plan(sdb, t);
  if (!p.ok) return p;
  const ready = await processReadiness(sdb, t);
  if (!ready.ok) return ready;
  const missingCount = ready.missing.filter((m) => !m.extra).reduce((s, m) => s + m.count, 0);
  if (missingCount > 0 && !allowMissing) return { ok: false, error: "missing", missing: missingCount };
  const examId = t.kind === "EXAM" ? t.examId! : null;
  const existing = await sdb.resultBatch.findFirst({ where: { sessionId: t.sessionId, classId: t.classId, kind: t.kind, examId }, select: { id: true, status: true } });
  if (existing?.status === "PUBLISHED") return { ok: false, error: "published" };

  const d = await load(sdb, t, p.examIds);
  if (d.enrollments.length === 0) return { ok: false, error: "noStudents" };
  // The admin's "leave this exam out for this subject" (weighted results only).
  const adjustments = p.method === "WEIGHTED"
    ? await sdb.resultAdjustment.findMany({ where: { sessionId: t.sessionId, enrollmentId: { in: d.enrollments.map((e) => e.id) }, examId: { in: p.examIds } }, select: { enrollmentId: true, subjectId: true, examId: true } })
    : [];
  const leftOut = new Set(adjustments.map((a) => `${a.enrollmentId}:${a.subjectId}:${a.examId}`));
  const rounding: MarksRounding = (await sdb.schoolSetting.findFirst({ select: { marksRounding: true } }))?.marksRounding ?? "NONE";
  const attendance = await attendanceUpTo(sdb, d.enrollments.map((e) => e.id), t.kind === "EXAM" ? t.examId! : null);
  const rows = d.enrollments.map((s) => {
    const { groups, paperInput } = studentSubjects(s, d);
    let r: GpaResult;
    let perExam: Record<string, Record<number, { obtained: number; full: number; percent: number; absent: boolean; missing: boolean }[]>> = {};
    const papersOf: Record<string, ({ code: string; nameBn: string; nameEn: string } & ReturnType<typeof paperMarks>)[]> = {};
    if (p.method === "WEIGHTED") {
      const input: WeightedSubjectInput[] = groups.map((g) => ({
        key: String(g.key), kind: g.fourth ? "FOURTH" : g.counts ? "COMPULSORY" : "EXTRA",
        papers: [...g.papers.values()].map((byExam) => ({ byExam: Object.fromEntries([...byExam].filter(([eid]) => !leftOut.has(`${s.id}:${g.key}:${eid}`)).map(([eid, es]) => [eid, paperInput(es)])) })),
      }));
      const w = weightedGpa(input, p.weights, p.scale, rounding);
      r = w;
      perExam = Object.fromEntries(w.weighted.map((x) => [x.key, Object.fromEntries(p.weights.map((ew) => [ew.examId, x.papers.map((pp) => pp.perExam.find((e) => e.examId === ew.examId)!)]))]));
    } else {
      const input: SubjectInput[] = groups.map((g) => ({ key: String(g.key), kind: g.fourth ? "FOURTH" : g.counts ? "COMPULSORY" : "EXTRA", papers: [...g.papers.values()].map((byExam) => paperInput(byExam.get(p.examIds[0])!)) }));
      r = gpaResult(input, p.scale, rounding);
      // a two-paper subject (Bangla 1st + 2nd paper): each paper's own code, name and marks for the
      // marksheet's rows; the grade stays the subject's
      for (const g of groups) {
        if (g.papers.size < 2) continue;
        papersOf[String(g.key)] = [...g.papers.values()]
          .map((byExam) => byExam.get(p.examIds[0])!)
          .sort((a, b) => a.subject.code.localeCompare(b.subject.code))
          .map((es) => ({ code: es.subject.code, nameBn: es.subject.nameBn, nameEn: es.subject.nameEn, ...paperMarks(paperInput(es)) }));
      }
    }
    const names = new Map(groups.map((g) => [String(g.key), g]));
    return { s, r, names, perExam, papersOf };
  });
  // the merit list is the regulars' (an irregular sits some subjects only); the failed follow the passed
  const places = meritPlaces(rows.filter(({ s }) => s.status !== "IRREGULAR").map(({ s, r }) => ({ id: s.id, gpa: r.gpa, total: r.totalMarks, roll: s.roll, sectionId: s.sectionId, passed: r.passed, failed: r.failedCount })));
  const highest = highestMarks(rows.map(({ s, r }) => ({ irregular: s.status === "IRREGULAR", subjects: r.subjects })));

  const batchId = await sdb.$transaction(async (tx) => {
    const batch = existing
      ? await tx.resultBatch.update({ where: { id: existing.id }, data: { status: "PROCESSED", processedAt: new Date() }, select: { id: true } })
      : await tx.resultBatch.create({ data: { schoolId, sessionId: t.sessionId, classId: t.classId, kind: t.kind, examId, status: "PROCESSED", processedAt: new Date() }, select: { id: true } });
    await tx.result.deleteMany({ where: { batchId: batch.id } });
    await tx.result.createMany({
      data: rows.map(({ s, r, names, perExam, papersOf }) => ({
        schoolId, batchId: batch.id, enrollmentId: s.id,
        totalMarks: new Prisma.Decimal(r.totalMarks), gpa: new Prisma.Decimal(r.gpa ?? 0), letterGrade: r.letter ?? "", isPassed: r.passed,
        failedSubjects: r.failedCount, meritPosition: places.get(s.id)?.class ?? null,
        details: {
          graded: r.gpa !== null, uncapped: r.uncapped, fullMarks: r.fullMarks, sectionPosition: places.get(s.id)?.section ?? null,
          ...(s.status === "IRREGULAR" ? { irregular: true } : {}),
          ...(rounding !== "NONE" ? { rounding } : {}),
          attendance: attendance.get(s.id) ?? null,
          subjects: r.subjects.map((x) => {
            const g = names.get(x.key)!;
            const adjusted = p.examIds.filter((eid) => leftOut.has(`${s.id}:${g.key}:${eid}`));
            return { ...x, code: g.code, nameBn: g.nameBn, nameEn: g.nameEn, highest: highest.get(x.key) ?? null, ...(perExam[x.key] ? { perExam: perExam[x.key] } : {}), ...(papersOf[x.key] ? { papers: papersOf[x.key] } : {}), ...(adjusted.length ? { leftOut: adjusted } : {}) };
          }),
        } as Prisma.InputJsonValue,
      })),
    });
    await audit(tx, {
      schoolId, userId: actorId, action: "PROCESS", entity: "ResultBatch", entityId: batch.id,
      after: { kind: t.kind, method: p.method, exams: p.examIds.map((id) => p.examNames[id]).join(" + "), scale: p.scaleName, rounding, students: rows.length, passed: rows.filter((x) => x.r.passed).length, missingMarks: missingCount },
    });
    return batch.id;
  });
  return { ok: true, batchId, students: rows.length, passed: rows.filter((x) => x.r.passed).length, missing: missingCount };
}

/**
 * Each student's attendance in this session up to the exam's last day (`examId`; an exam without
 * dates, or a final result: up to today), counted like everywhere else (services/attendance.ts:
 * late counts as attended, leave is left out of the rate). No attendance taken → no entry.
 */
async function attendanceUpTo(sdb: SchoolDb, enrollmentIds: number[], examId: number | null) {
  const exam = examId ? await sdb.exam.findUnique({ where: { id: examId }, select: { endDate: true, startDate: true } }) : null;
  const until = exam?.endDate ?? exam?.startDate ?? new Date();
  const rows = await sdb.attendance.groupBy({ by: ["enrollmentId", "status"], where: { enrollmentId: { in: enrollmentIds }, date: { lte: until } }, _count: { _all: true } });
  const out = new Map<number, { attended: number; absent: number; leave: number; days: number; rate: number | null }>();
  for (const id of enrollmentIds) {
    const mine = rows.filter((r) => r.enrollmentId === id);
    if (mine.length === 0) continue;
    const t = tally(mine.flatMap((r) => Array<typeof r.status>(r._count._all).fill(r.status)));
    out.set(id, { attended: t.present + t.late, absent: t.absent, leave: t.leave, days: t.marked, rate: t.rate });
  }
  return out;
}

/** The batches of a session + class, newest first, with how many passed. */
export async function listBatches(sdb: SchoolDb, sessionId: number, classId: number) {
  const batches = await sdb.resultBatch.findMany({
    where: { sessionId, classId },
    orderBy: [{ processedAt: "desc" }, { id: "desc" }],
    select: { id: true, kind: true, examId: true, status: true, processedAt: true, publishedAt: true, exam: { select: { name: true } }, _count: { select: { results: true } } },
  });
  const passed = await sdb.result.groupBy({ by: ["batchId"], where: { batchId: { in: batches.map((b) => b.id) }, isPassed: true }, _count: { _all: true } });
  return batches.map((b) => ({ ...b, students: b._count.results, passed: passed.find((p) => p.batchId === b.id)?._count._all ?? 0 }));
}
