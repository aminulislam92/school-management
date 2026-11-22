// The admin's side of the marks deadline (ADMIN, US-7.2). Always called with `sdb`.
//   - set or clear an exam's marks deadline (the rules: marks-window.ts)
//   - extensions: let one teacher enter marks after the deadline until a time, for the whole
//     exam or one of their sheets, with a reason; take one back early
// A teacher's sheets are their subject assignments in the exam's session, for its classes and
// subjects (the same pairs the marks page shows them). Every change is in AuditLog.
//   - requests: a teacher past the deadline asks for an extension (one sheet or all theirs) with
//     a reason; the admin approves (an extension until a chosen time is made) or declines with
//     a note. One request per scope waiting at a time, at most MAX_PENDING per teacher and exam.
import "server-only";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { myMarkSheets, sheetKey, sheetStates, type MarksUser } from "./marks";
import { MAX_PENDING, type ExtensionInput } from "./marks-window";
import { notify } from "@/server/notifications/notify";

type Name = { nameBn: string | null; nameEn: string };

/** Teachers with sheets in this exam, their sheets, and every extension given (newest first). */
export async function marksTimeOverview(sdb: SchoolDb, examId: number) {
  const exam = await sdb.exam.findUnique({
    where: { id: examId },
    select: {
      id: true, name: true, sessionId: true, marksDeadline: true, marksLocked: true,
      subjects: { select: { id: true, classId: true, subjectId: true, subject: { select: { code: true, nameBn: true, nameEn: true } } } },
    },
  });
  if (!exam) return null;
  const assignments = await sdb.teacherSubjectAssignment.findMany({
    where: { sessionId: exam.sessionId, subjectId: { in: [...new Set(exam.subjects.map((s) => s.subjectId))] }, section: { classId: { in: [...new Set(exam.subjects.map((s) => s.classId))] } } },
    orderBy: [{ section: { class: { order: "asc" } } }, { section: { name: "asc" } }],
    select: {
      sectionId: true, subjectId: true,
      section: { select: { name: true, classId: true, class: { select: { nameBn: true, nameEn: true } } } },
      staff: { select: { id: true, nameBn: true, nameEn: true, isActive: true } },
    },
  });
  const teachers = new Map<number, { id: number; name: Name; sheets: { sectionId: number; examSubjectId: number; class: { nameBn: string; nameEn: string }; section: string; subject: { code: string; nameBn: string; nameEn: string } }[] }>();
  for (const a of assignments) {
    if (!a.staff.isActive) continue;
    const es = exam.subjects.find((s) => s.subjectId === a.subjectId && s.classId === a.section.classId);
    if (!es) continue;
    const t = teachers.get(a.staff.id) ?? { id: a.staff.id, name: { nameBn: a.staff.nameBn, nameEn: a.staff.nameEn }, sheets: [] };
    t.sheets.push({ sectionId: a.sectionId, examSubjectId: es.id, class: a.section.class, section: a.section.name, subject: es.subject });
    teachers.set(a.staff.id, t);
  }
  const extensions = await sdb.marksExtension.findMany({
    where: { examId },
    orderBy: [{ until: "desc" }, { id: "desc" }],
    select: {
      id: true, until: true, reason: true, createdAt: true, sectionId: true, examSubjectId: true,
      staff: { select: { id: true, nameBn: true, nameEn: true } },
      section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } },
      examSubject: { select: { subject: { select: { code: true, nameBn: true, nameEn: true } } } },
      createdBy: { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } },
    },
  });
  const requests = await sdb.marksExtensionRequest.findMany({
    where: { examId },
    orderBy: [{ id: "desc" }],
    take: 60,
    select: {
      id: true, status: true, reason: true, note: true, createdAt: true, decidedAt: true, sectionId: true, examSubjectId: true,
      staff: { select: { id: true, nameBn: true, nameEn: true } },
      section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } },
      examSubject: { select: { subject: { select: { code: true, nameBn: true, nameEn: true } } } },
    },
  });
  return {
    exam: { id: exam.id, name: exam.name, marksDeadline: exam.marksDeadline, marksLocked: exam.marksLocked },
    pending: requests.filter((r) => r.status === "PENDING").reverse(), // oldest first
    decided: requests.filter((r) => r.status !== "PENDING").slice(0, 10),
    teachers: [...teachers.values()].sort((a, b) => a.name.nameEn.localeCompare(b.name.nameEn)),
    extensions,
  };
}
export type MarksTimeOverview = NonNullable<Awaited<ReturnType<typeof marksTimeOverview>>>;

type Change = { ok: true } | { ok: false; errors: Record<string, string> };

export async function setMarksDeadline(sdb: SchoolDb, schoolId: number, examId: number, deadline: Date | null, actorId: number): Promise<Change> {
  const e = await sdb.exam.findUnique({ where: { id: examId }, select: { name: true, marksDeadline: true } });
  if (!e) return { ok: false, errors: { form: "notFound" } };
  if ((e.marksDeadline?.getTime() ?? null) === (deadline?.getTime() ?? null)) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.exam.update({ where: { id: examId }, data: { marksDeadline: deadline } });
    await audit(tx, {
      schoolId, userId: actorId, action: "MARKS_DEADLINE", entity: "Exam", entityId: `${examId} ${e.name}`,
      before: { marksDeadline: e.marksDeadline?.toISOString() ?? null }, after: { marksDeadline: deadline?.toISOString() ?? null },
    });
  });
  return { ok: true };
}

/** Give a teacher an extension. Only for a teacher with sheets in this exam (and that sheet, when one is chosen). */
export async function grantExtension(sdb: SchoolDb, schoolId: number, examId: number, input: ExtensionInput, actorId: number): Promise<Change> {
  const o = await marksTimeOverview(sdb, examId);
  if (!o) return { ok: false, errors: { form: "notFound" } };
  const teacher = o.teachers.find((t) => t.id === input.staffId);
  if (!teacher) return { ok: false, errors: { staffId: "teacher" } };
  const sheet = input.sheet && teacher.sheets.find((s) => s.sectionId === input.sheet!.sectionId && s.examSubjectId === input.sheet!.examSubjectId);
  if (input.sheet && !sheet) return { ok: false, errors: { sheet: "notTheirs" } };
  await sdb.$transaction(async (tx) => {
    const x = await tx.marksExtension.create({
      data: { schoolId, examId, staffId: input.staffId, sectionId: input.sheet?.sectionId ?? null, examSubjectId: input.sheet?.examSubjectId ?? null, until: input.until, reason: input.reason, createdById: actorId },
      select: { id: true },
    });
    await audit(tx, {
      schoolId, userId: actorId, action: "MARKS_EXTEND", entity: "Exam", entityId: `${examId} ${o.exam.name}`,
      after: { extension: x.id, teacher: teacher.name.nameEn, sheet: sheet ? `${sheet.class.nameEn} ${sheet.section} / ${sheet.subject.code}` : "all", until: input.until.toISOString(), reason: input.reason },
    });
  });
  return { ok: true };
}

/** Take an extension back (it stops at once). */
export async function revokeExtension(sdb: SchoolDb, schoolId: number, examId: number, extensionId: number, actorId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const x = await sdb.marksExtension.findFirst({ where: { id: extensionId, examId }, select: { id: true, until: true, reason: true, staff: { select: { nameEn: true } }, exam: { select: { name: true } } } });
  if (!x) return { ok: false, error: "notFound" };
  await sdb.$transaction(async (tx) => {
    await tx.marksExtension.delete({ where: { id: x.id } });
    await audit(tx, {
      schoolId, userId: actorId, action: "MARKS_UNEXTEND", entity: "Exam", entityId: `${examId} ${x.exam.name}`,
      before: { extension: x.id, teacher: x.staff.nameEn, until: x.until.toISOString(), reason: x.reason },
    });
  });
  return { ok: true };
}

// ── Requests ─────────────────────────────────────────────────────────────

/** A teacher asks for an extension, from a sheet that has closed for them (`all`: every sheet of theirs). */
export async function requestExtension(
  sdb: SchoolDb, schoolId: number, user: MarksUser, examId: number, sheet: { sectionId: number; examSubjectId: number }, input: { all: boolean; reason: string },
): Promise<{ ok: true; requestId: number } | { ok: false; error: "notAllowed" | "notClosed" | "already" | "tooMany" }> {
  const staff = await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true, nameEn: true, nameBn: true } });
  const list = await myMarkSheets(sdb, user, examId);
  const mine = list?.sheets.find((s) => s.sectionId === sheet.sectionId && s.examSubjectId === sheet.examSubjectId);
  if (!staff || !list || !mine) return { ok: false, error: "notAllowed" };
  const state = (await sheetStates(sdb, user, list.exam, [sheet], new Date())).get(sheetKey(sheet.sectionId, sheet.examSubjectId));
  if (!state || state.open || state.why !== "closed") return { ok: false, error: "notClosed" };
  const scope = input.all ? { sectionId: null, examSubjectId: null } : sheet;
  const waiting = await sdb.marksExtensionRequest.findMany({ where: { examId, staffId: staff.id, status: "PENDING" }, select: { sectionId: true, examSubjectId: true } });
  if (waiting.some((w) => w.sectionId === scope.sectionId && w.examSubjectId === scope.examSubjectId)) return { ok: false, error: "already" };
  if (waiting.length >= MAX_PENDING) return { ok: false, error: "tooMany" };
  const requestId = await sdb.$transaction(async (tx) => {
    const r = await tx.marksExtensionRequest.create({ data: { schoolId, examId, staffId: staff.id, ...scope, reason: input.reason }, select: { id: true } });
    await audit(tx, {
      schoolId, userId: user.id, action: "MARKS_REQUEST", entity: "Exam", entityId: `${examId} ${list.exam.name}`,
      after: { request: r.id, teacher: staff.nameEn, sheet: input.all ? "all" : `${mine.class.nameEn} ${mine.section} / ${mine.subject.code}`, reason: input.reason },
    });
    // T14.3: those who run exams
    await notify(tx, { schoolId, to: { permission: "exam.manage", except: user.id }, kind: "marks.requested", params: { name: staff.nameBn ?? staff.nameEn, exam: list.exam.name }, link: `/admin/exams/${examId}`, refKey: `marks:${r.id}` });
    return r.id;
  });
  return { ok: true, requestId };
}

/** This teacher's requests in an exam, newest first (for the marks page). */
export async function myRequests(sdb: SchoolDb, user: MarksUser, examId: number) {
  const staff = await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
  if (!staff) return [];
  return sdb.marksExtensionRequest.findMany({
    where: { examId, staffId: staff.id },
    orderBy: { id: "desc" },
    take: 20,
    select: { id: true, status: true, reason: true, note: true, createdAt: true, decidedAt: true, sectionId: true, examSubjectId: true },
  });
}

export type Decision = { approve: true; until: Date } | { approve: false; note: string };

/** The admin's answer to a waiting request. Approving makes the extension (same scope, the teacher's reason). */
export async function decideRequest(sdb: SchoolDb, schoolId: number, examId: number, requestId: number, d: Decision, actorId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await sdb.marksExtensionRequest.findFirst({
    where: { id: requestId, examId },
    select: { id: true, status: true, staffId: true, sectionId: true, examSubjectId: true, reason: true, staff: { select: { nameEn: true, userId: true } }, exam: { select: { name: true } } },
  });
  if (!r) return { ok: false, error: "notFound" };
  if (r.status !== "PENDING") return { ok: false, error: "decided" };
  if (d.approve) {
    // the teacher must still have that sheet (assignments can change)
    const o = await marksTimeOverview(sdb, examId);
    const teacher = o?.teachers.find((t) => t.id === r.staffId);
    const hasSheet = r.sectionId === null || !!teacher?.sheets.some((s) => s.sectionId === r.sectionId && s.examSubjectId === r.examSubjectId);
    if (!teacher || !hasSheet) return { ok: false, error: "notTheirs" };
  }
  const now = new Date();
  await sdb.$transaction(async (tx) => {
    let extensionId: number | null = null;
    if (d.approve) {
      const x = await tx.marksExtension.create({
        data: { schoolId, examId, staffId: r.staffId, sectionId: r.sectionId, examSubjectId: r.examSubjectId, until: d.until, reason: r.reason, createdById: actorId },
        select: { id: true },
      });
      extensionId = x.id;
    }
    const n = await tx.marksExtensionRequest.updateMany({
      where: { id: r.id, status: "PENDING" },
      data: { status: d.approve ? "APPROVED" : "DECLINED", decidedById: actorId, decidedAt: now, note: d.approve ? null : d.note || null, extensionId },
    });
    if (n.count !== 1) throw new Error("changed"); // decided meanwhile in another tab: nothing saved
    await audit(tx, {
      schoolId, userId: actorId, action: d.approve ? "MARKS_REQUEST_APPROVE" : "MARKS_REQUEST_DECLINE", entity: "Exam", entityId: `${examId} ${r.exam.name}`,
      before: { request: r.id, status: "PENDING" },
      after: { request: r.id, status: d.approve ? "APPROVED" : "DECLINED", teacher: r.staff.nameEn, ...(d.approve ? { extension: extensionId, until: d.until.toISOString() } : { note: d.note }) },
    });
    // T14.3: the answer → the teacher
    if (r.staff.userId) await notify(tx, { schoolId, to: { userIds: [r.staff.userId], except: actorId }, kind: "marks.decided", params: { status: d.approve ? "APPROVED" : "DECLINED", exam: r.exam.name }, link: "/admin/marks", refKey: `marks-decided:${r.id}` });
  });
  return { ok: true };
}

/** Exams with requests waiting, for the admin's dashboard. */
export async function waitingRequests(sdb: SchoolDb) {
  const rows = await sdb.marksExtensionRequest.findMany({ where: { status: "PENDING" }, select: { examId: true, exam: { select: { name: true } } } });
  const byExam = new Map<number, { examId: number; exam: string; n: number }>();
  for (const r of rows) byExam.set(r.examId, { examId: r.examId, exam: r.exam.name, n: (byExam.get(r.examId)?.n ?? 0) + 1 });
  return [...byExam.values()].sort((a, b) => b.n - a.n);
}
