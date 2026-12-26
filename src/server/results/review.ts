// Reviewing and publishing results (US-7.5). Always called with `sdb`.
//   - the admin sees every batch; a class teacher sees the batches of the classes where they
//     are class teacher, and only their own section's students
//   - publish: PROCESSED → PUBLISHED, now or at a set time (scheduled = publishedAt ahead,
//     publish-time.ts); unpublish / cancel the schedule: back, with a reason
//   - adjustments (weighted final results): leave one exam out for one student's subject when
//     they were absent in it; takes effect when the result is processed again
//   - remarks: a teacher's comment on a student's result (admin, or the section's class teacher),
//     only while the batch isn't published; shown on the marksheet and in the portal
// Every change is in AuditLog.
import "server-only";
import type { Role } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { cleanReason } from "@/server/fees/corrections";
import { cleanRemark } from "./remark";

export type Reviewer = { id: number; roles: readonly Role[] };
const isAdmin = (u: Reviewer) => u.roles.includes("ADMIN");

/** null = everything (admin); otherwise the sections this user is class teacher of. */
async function ownSections(sdb: SchoolDb, user: Reviewer) {
  if (isAdmin(user)) return null;
  const staff = await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
  if (!staff) return [];
  return sdb.classTeacherAssignment.findMany({ where: { staffId: staff.id }, select: { sessionId: true, sectionId: true, section: { select: { classId: true } } } });
}

export async function reviewBatches(sdb: SchoolDb, user: Reviewer, sessionId: number) {
  const own = await ownSections(sdb, user);
  const classIds = own?.filter((o) => o.sessionId === sessionId).map((o) => o.section.classId);
  const batches = await sdb.resultBatch.findMany({
    where: { sessionId, status: { not: "DRAFT" }, ...(classIds ? { classId: { in: classIds } } : {}) },
    orderBy: [{ class: { order: "asc" } }, { kind: "desc" }, { id: "asc" }],
    select: {
      id: true, kind: true, status: true, processedAt: true, publishedAt: true,
      class: { select: { id: true, nameBn: true, nameEn: true } }, exam: { select: { name: true } },
      _count: { select: { results: true } },
    },
  });
  const passed = await sdb.result.groupBy({ by: ["batchId"], where: { batchId: { in: batches.map((b) => b.id) }, isPassed: true }, _count: { _all: true } });
  return batches.map((b) => ({ ...b, students: b._count.results, passed: passed.find((p) => p.batchId === b.id)?._count._all ?? 0 }));
}

export type SubjectDetail = {
  key: string; code: string; nameBn: string; nameEn: string; kind: "COMPULSORY" | "FOURTH" | "EXTRA"; // EXTRA: not counted (T4.21)
  obtained: number; full: number; percent: number; letter: string | null; point: number | null;
  failed: boolean; failedParts: string[]; absent: boolean; missing: boolean;
  perExam?: Record<string, { examId: number; obtained: number; full: number; percent: number; absent: boolean; missing: boolean }[]>;
  leftOut?: number[];
  /** CQ / MCQ / practical marks of all papers together (results processed before this: none) */
  parts?: Partial<Record<"written" | "mcq" | "practical", { obtained: number; full: number }>>;
  /** a two-paper subject's papers, each with its own code and marks (one exam's results processed since this; else none) */
  papers?: { code: string; nameBn: string; nameEn: string; obtained: number; full: number; absent: boolean; missing: boolean; parts: Partial<Record<"written" | "mcq" | "practical", { obtained: number; full: number }>> }[];
  highest?: number | null; // the class's highest marks in this subject (T4.20; older results: none)
};
/** `irregular`: an irregular board candidate (only their own subjects, no merit place). */
export type AttendanceDetail = { attended: number; absent: number; leave: number; days: number; rate: number | null };
export type ResultDetails = {
  graded: boolean; uncapped: number | null; fullMarks: number; sectionPosition: number | null; irregular?: boolean; subjects: SubjectDetail[];
  rounding?: "HALF_UP" | "UP"; // fractional marks made whole (T4.20)
  attendance?: AttendanceDetail | null; // in the session up to the exam (T4.20; older results: none)
};

/** One batch with its results, or null when this user may not see it. */
export async function batchDetail(sdb: SchoolDb, user: Reviewer, batchId: number, sectionId?: number) {
  const batch = await sdb.resultBatch.findUnique({
    where: { id: batchId },
    select: {
      id: true, sessionId: true, classId: true, kind: true, examId: true, status: true, processedAt: true, publishedAt: true, onWebsite: true, webLookups: true,
      session: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } }, exam: { select: { name: true } },
      publishedBy: { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } },
    },
  });
  if (!batch) return null;
  const own = await ownSections(sdb, user);
  const mine = own?.filter((o) => o.sessionId === batch.sessionId && o.section.classId === batch.classId).map((o) => o.sectionId);
  if (mine && mine.length === 0) return null;
  const sections = await sdb.section.findMany({ where: { classId: batch.classId, ...(mine ? { id: { in: mine } } : {}) }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const shown = sectionId && sections.some((s) => s.id === sectionId) ? [sectionId] : sections.map((s) => s.id);
  const [results, config, adjustments] = await Promise.all([
    sdb.result.findMany({
      where: { batchId, enrollment: { sectionId: { in: shown } } },
      orderBy: [{ meritPosition: "asc" }, { id: "asc" }],
      select: {
        id: true, gpa: true, letterGrade: true, isPassed: true, totalMarks: true, failedSubjects: true, meritPosition: true, details: true,
        enrollment: { select: { id: true, roll: true, section: { select: { id: true, name: true } }, student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true } } } },
      },
    }),
    batch.kind === "FINAL"
      ? sdb.resultConfig.findUnique({ where: { sessionId_classId: { sessionId: batch.sessionId, classId: batch.classId } }, select: { method: true, weights: { select: { examId: true, weightPercent: true, exam: { select: { name: true } } } } } })
      : null,
    sdb.resultAdjustment.findMany({
      where: { sessionId: batch.sessionId, enrollment: { classId: batch.classId, sectionId: { in: shown } } },
      orderBy: { id: "asc" },
      select: { id: true, enrollmentId: true, subjectId: true, examId: true, reason: true, createdAt: true },
    }),
  ]);
  const remarks = await sdb.resultRemark.findMany({ where: { batchId, enrollmentId: { in: results.map((r) => r.enrollment.id) } }, select: { enrollmentId: true, text: true } });
  const remarkOf = new Map(remarks.map((x) => [x.enrollmentId, x.text]));
  const all = results.map((r) => ({ ...r, gpa: r.gpa.toNumber(), totalMarks: r.totalMarks.toNumber(), details: r.details as unknown as ResultDetails, remark: remarkOf.get(r.enrollment.id) ?? null }));
  return {
    batch,
    sections,
    shownSection: sectionId && shown.length === 1 ? sectionId : null,
    weights: config?.method === "WEIGHTED" ? config.weights.map((w) => ({ examId: w.examId, exam: w.exam.name, weight: w.weightPercent.toNumber() })) : null,
    adjustments,
    results: all,
    summary: {
      students: all.length,
      passed: all.filter((r) => r.isPassed).length,
      aPlus: all.filter((r) => r.details.graded && r.gpa === 5).length,
    },
    canManage: isAdmin(user),
    // the admin and the class teacher (their own section: only those rows are loaded) write remarks
    canRemark: batch.status !== "PUBLISHED",
  };
}
export type BatchDetail = NonNullable<Awaited<ReturnType<typeof batchDetail>>>;

type Change = { ok: true } | { ok: false; error: string };

/** Publish now, or at `at` (scheduled: status PUBLISHED, `publishedAt` ahead; see publish-time.ts). */
export async function publishBatch(sdb: SchoolDb, schoolId: number, batchId: number, actorId: number, at?: Date): Promise<Change> {
  const b = await sdb.resultBatch.findUnique({ where: { id: batchId }, select: { status: true, class: { select: { nameEn: true } }, exam: { select: { name: true } }, kind: true } });
  if (!b) return { ok: false, error: "notFound" };
  if (b.status !== "PROCESSED") return { ok: false, error: b.status === "PUBLISHED" ? "alreadyPublished" : "notProcessed" };
  await sdb.$transaction(async (tx) => {
    const n = await tx.resultBatch.updateMany({ where: { id: batchId, status: "PROCESSED" }, data: { status: "PUBLISHED", publishedAt: at ?? new Date(), publishedById: actorId } });
    if (n.count !== 1) throw new Error("changed");
    await audit(tx, {
      schoolId, userId: actorId, action: at ? "SCHEDULE" : "PUBLISH", entity: "ResultBatch", entityId: batchId, before: { status: "PROCESSED" },
      after: { status: "PUBLISHED", ...(at ? { publishAt: at.toISOString() } : {}), class: b.class.nameEn, result: b.kind === "FINAL" ? "final" : b.exam?.name },
    });
  });
  return { ok: true };
}

/** Move a scheduled time (only while it is still ahead). */
export async function rescheduleBatch(sdb: SchoolDb, schoolId: number, batchId: number, at: Date, actorId: number): Promise<Change> {
  const b = await sdb.resultBatch.findUnique({ where: { id: batchId }, select: { status: true, publishedAt: true } });
  if (!b) return { ok: false, error: "notFound" };
  const now = new Date();
  if (b.status !== "PUBLISHED" || !b.publishedAt || b.publishedAt <= now) return { ok: false, error: "notScheduled" };
  const before = b.publishedAt;
  await sdb.$transaction(async (tx) => {
    const n = await tx.resultBatch.updateMany({ where: { id: batchId, status: "PUBLISHED", publishedAt: before }, data: { publishedAt: at, publishedById: actorId } });
    if (n.count !== 1) throw new Error("changed");
    await audit(tx, { schoolId, userId: actorId, action: "RESCHEDULE", entity: "ResultBatch", entityId: batchId, before: { publishAt: before.toISOString() }, after: { publishAt: at.toISOString() } });
  });
  return { ok: true };
}

export async function unpublishBatch(sdb: SchoolDb, schoolId: number, batchId: number, rawReason: string, actorId: number): Promise<Change> {
  const reason = cleanReason(rawReason);
  if (!reason) return { ok: false, error: "reason" };
  const b = await sdb.resultBatch.findUnique({ where: { id: batchId }, select: { status: true, publishedAt: true, class: { select: { nameEn: true } } } });
  if (!b) return { ok: false, error: "notFound" };
  if (b.status !== "PUBLISHED") return { ok: false, error: "notPublished" };
  const wasScheduled = !!b.publishedAt && b.publishedAt > new Date();
  await sdb.$transaction(async (tx) => {
    await tx.resultBatch.update({ where: { id: batchId }, data: { status: "PROCESSED", publishedAt: null, publishedById: null } });
    await audit(tx, {
      schoolId, userId: actorId, action: wasScheduled ? "UNSCHEDULE" : "UNPUBLISH", entity: "ResultBatch", entityId: batchId,
      before: { status: "PUBLISHED", ...(wasScheduled ? { publishAt: b.publishedAt!.toISOString() } : {}) }, after: { status: "PROCESSED", reason, class: b.class.nameEn },
    });
  });
  return { ok: true };
}

/** Leave `examId` out of one student's weighted subject (they were absent in it). */
export async function addAdjustment(sdb: SchoolDb, schoolId: number, input: { batchId: number; enrollmentId: number; subjectKey: number; examId: number; reason: string }, actorId: number): Promise<Change> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, error: "reason" };
  const b = await sdb.resultBatch.findUnique({ where: { id: input.batchId }, select: { sessionId: true, classId: true, kind: true, status: true } });
  if (!b || b.kind !== "FINAL") return { ok: false, error: "notFound" };
  if (b.status === "PUBLISHED") return { ok: false, error: "published" };
  const r = await sdb.result.findFirst({ where: { batchId: input.batchId, enrollmentId: input.enrollmentId }, select: { details: true, enrollment: { select: { roll: true, student: { select: { studentCode: true } } } } } });
  if (!r) return { ok: false, error: "notFound" };
  const subject = (r.details as unknown as ResultDetails).subjects.find((x) => x.key === String(input.subjectKey));
  // absent in that exam, or left out before (an adjustment taken off, not processed again yet)
  const absentThere = subject?.perExam?.[String(input.examId)]?.some((p) => p.absent) || subject?.leftOut?.includes(input.examId);
  if (!subject || !absentThere) return { ok: false, error: "notAbsent" };
  const exists = await sdb.resultAdjustment.findFirst({ where: { enrollmentId: input.enrollmentId, subjectId: input.subjectKey, examId: input.examId }, select: { id: true } });
  if (exists) return { ok: false, error: "already" };
  await sdb.$transaction(async (tx) => {
    await tx.resultAdjustment.create({ data: { schoolId, sessionId: b.sessionId, enrollmentId: input.enrollmentId, subjectId: input.subjectKey, examId: input.examId, reason, createdById: actorId } });
    await audit(tx, { schoolId, userId: actorId, action: "ADJUST", entity: "Result", entityId: `${r.enrollment.student.studentCode} / ${subject.code}`, after: { leftOutExam: input.examId, reason } });
  });
  return { ok: true };
}

export async function removeAdjustment(sdb: SchoolDb, schoolId: number, adjustmentId: number, actorId: number): Promise<Change> {
  const a = await sdb.resultAdjustment.findUnique({ where: { id: adjustmentId }, select: { id: true, examId: true, reason: true, subject: { select: { code: true } }, enrollment: { select: { student: { select: { studentCode: true } } } } } });
  if (!a) return { ok: false, error: "notFound" };
  await sdb.$transaction(async (tx) => {
    await tx.resultAdjustment.delete({ where: { id: adjustmentId } });
    await audit(tx, { schoolId, userId: actorId, action: "UNADJUST", entity: "Result", entityId: `${a.enrollment.student.studentCode} / ${a.subject.code}`, before: { leftOutExam: a.examId, reason: a.reason } });
  });
  return { ok: true };
}

/**
 * Write (or with an empty text, take away) the remark on one student's result. The user must be
 * able to see that student in the batch (batchDetail: a class teacher only their own section),
 * and the batch must not be published (unpublish first, like any other change to a result).
 */
export async function saveRemark(sdb: SchoolDb, schoolId: number, user: Reviewer, input: { batchId: number; enrollmentId: number; text: string }): Promise<Change> {
  const d = await batchDetail(sdb, user, input.batchId);
  const r = d?.results.find((x) => x.enrollment.id === input.enrollmentId);
  if (!d || !r) return { ok: false, error: "notFound" };
  if (!d.canRemark) return { ok: false, error: "published" };
  const text = cleanRemark(input.text);
  if ((r.remark ?? "") === text) return { ok: true };
  const where = { batchId_enrollmentId: { batchId: input.batchId, enrollmentId: input.enrollmentId } };
  await sdb.$transaction(async (tx) => {
    if (text === "") await tx.resultRemark.delete({ where });
    else await tx.resultRemark.upsert({ where, update: { text, updatedById: user.id }, create: { schoolId, batchId: input.batchId, enrollmentId: input.enrollmentId, text, updatedById: user.id } });
    await audit(tx, {
      schoolId, userId: user.id, action: "REMARK", entity: "Result", entityId: `${r.enrollment.student.studentCode} / ${d.batch.class.nameEn} / ${d.batch.kind === "FINAL" ? "final" : (d.batch.exam?.name ?? "")}`,
      before: { remark: r.remark ?? "" }, after: { remark: text },
    });
  });
  return { ok: true };
}

/** Keep this result off the website's result search (/results), or put it back. Audited. */
export async function setBatchOnWebsite(sdb: SchoolDb, schoolId: number, batchId: number, onWebsite: boolean, actorId: number) {
  const before = await sdb.resultBatch.findUnique({ where: { id: batchId }, select: { onWebsite: true } });
  if (!before) return { ok: false as const, error: "notFound" };
  await sdb.$transaction(async (tx) => {
    const changed = await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "ResultBatch", entityId: batchId, before, after: { onWebsite } });
    if (changed) await tx.resultBatch.update({ where: { id: batchId }, data: { onWebsite } });
  });
  return { ok: true as const };
}
