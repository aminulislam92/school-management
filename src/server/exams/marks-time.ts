// The admin's side of the marks deadline (ADMIN, US-7.2). Always called with `sdb`.
//   - set or clear an exam's marks deadline (the rules: marks-window.ts)
//   - extensions: let one teacher enter marks after the deadline until a time, for the whole
//     exam or one of their sheets, with a reason; take one back early
// A teacher's sheets are their subject assignments in the exam's session, for its classes and
// subjects (the same pairs the marks page shows them). Every change is in AuditLog.
import "server-only";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import type { ExtensionInput } from "./marks-window";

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
  return {
    exam: { id: exam.id, name: exam.name, marksDeadline: exam.marksDeadline, marksLocked: exam.marksLocked },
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
