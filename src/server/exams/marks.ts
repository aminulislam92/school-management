// Entering marks (TEACHER / CLASS_TEACHER / ADMIN, US-7.2). Always called with `sdb`.
//   - a teacher sees only the section + subject pairs they are assigned to in the exam's session
//     (academic setup → teachers); the admin sees every pair
//   - the sheet lists the section's students who sit that subject (group, religion, electives:
//     services/marks.ts), roll order
//   - never above a part's full marks; "absent" instead of marks; an emptied row is removed
//   - when the admin locks the exam's marks nobody can change them (until unlocked)
//   - after the exam's marks deadline a teacher can't enter or change marks, unless the admin
//     gave them an extension (marks-window.ts rules, marks-time.ts for the admin's side)
// Every save writes one AuditLog entry with only the students whose marks changed.
import "server-only";
import { Prisma, type Role } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { markLabel, markTotal, parseMarkRow, sitsSubject, type MarkEntry, type MarkPart, type RawMark } from "@/server/services/marks";
import { ONLY_SELECT, onlySubjects } from "@/server/board/sitting";
import { readSits } from "@/server/services/exam-rules";
import { partColumn, readMarksWorkbook } from "./marks-excel";
import { entryState, type EntryState } from "./marks-window";

export type MarksUser = { id: number; roles: readonly Role[] };
const isAdmin = (u: MarksUser) => u.roles.includes("ADMIN");
const SPLIT = { writtenFull: true, writtenPass: true, mcqFull: true, mcqPass: true, practicalFull: true, practicalPass: true } as const;
const text = (d: Prisma.Decimal | null) => (d === null ? null : d.toFixed(2));

async function examForMarks(sdb: SchoolDb, examId: number) {
  return sdb.exam.findUnique({
    where: { id: examId },
    select: {
      id: true, name: true, sessionId: true, marksLocked: true, marksDeadline: true,
      session: { select: { name: true } },
      classes: { select: { classId: true } },
      subjects: {
        orderBy: { id: "asc" },
        select: { id: true, classId: true, examDate: true, irregularOnly: true, sits: true, marksMode: true, ...SPLIT, subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOfId: true, religion: true } } },
      },
    },
  });
}

/** Which (section, subject) pairs this user may fill in for this exam. */
async function allowedPairs(sdb: SchoolDb, user: MarksUser, exam: NonNullable<Awaited<ReturnType<typeof examForMarks>>>) {
  const sections = await sdb.section.findMany({
    where: { classId: { in: exam.classes.map((c) => c.classId) } },
    orderBy: [{ class: { order: "asc" } }, { shift: "asc" }, { version: "asc" }, { name: "asc" }],
    select: { id: true, name: true, classId: true, isActive: true, class: { select: { nameBn: true, nameEn: true } } },
  });
  let assigned: Set<string> | null = null; // null = everything (admin)
  if (!isAdmin(user)) {
    assigned = new Set();
    const staff = await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
    if (staff) {
      const rows = await sdb.teacherSubjectAssignment.findMany({ where: { staffId: staff.id, sessionId: exam.sessionId, sectionId: { in: sections.map((s) => s.id) } }, select: { sectionId: true, subjectId: true } });
      for (const r of rows) assigned.add(`${r.sectionId}:${r.subjectId}`);
    }
  }
  // an old-curriculum subject (T8.8): a sheet only in sections with an irregular candidate who sits it
  const takers = new Set<string>();
  if (exam.subjects.some((s) => s.irregularOnly)) {
    const irregulars = await sdb.enrollment.findMany({ where: { sessionId: exam.sessionId, status: "IRREGULAR", sectionId: { in: sections.map((s) => s.id) } }, select: { sectionId: true, ...ONLY_SELECT } });
    for (const e of irregulars) for (const id of onlySubjects(e) ?? []) takers.add(`${e.sectionId}:${id}`);
  }
  const pairs: { section: (typeof sections)[number]; examSubject: (typeof exam.subjects)[number] }[] = [];
  for (const section of sections) {
    for (const es of exam.subjects.filter((s) => s.classId === section.classId)) {
      if (es.marksMode === "NONE") continue; // T9.1: no marks in this exam — no sheet
      if (es.irregularOnly && !takers.has(`${section.id}:${es.subject.paperOfId ?? es.subject.id}`) && !takers.has(`${section.id}:${es.subject.id}`)) continue;
      if (assigned && !assigned.has(`${section.id}:${es.subject.id}`)) continue;
      if (!assigned && !section.isActive) continue;
      pairs.push({ section, examSubject: es });
    }
  }
  return pairs;
}

export const sheetKey = (sectionId: number, examSubjectId: number) => `${sectionId}:${examSubjectId}`;

/**
 * Whether this user may enter marks on each sheet right now (marks-window.ts): locked, the
 * deadline, and — only once it has passed — this teacher's extensions. Key: sheetKey().
 */
export async function sheetStates(
  sdb: SchoolDb, user: MarksUser, exam: { id: number; marksLocked: boolean; marksDeadline: Date | null },
  sheets: readonly { sectionId: number; examSubjectId: number }[], now: Date,
): Promise<Map<string, EntryState>> {
  const late = !isAdmin(user) && !exam.marksLocked && !!exam.marksDeadline && now > exam.marksDeadline;
  let extensions: { sectionId: number | null; examSubjectId: number | null; until: Date }[] = [];
  if (late) {
    const staff = await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
    if (staff) extensions = await sdb.marksExtension.findMany({ where: { examId: exam.id, staffId: staff.id, until: { gt: now } }, select: { sectionId: true, examSubjectId: true, until: true } });
  }
  return new Map(sheets.map((sheet) => [
    sheetKey(sheet.sectionId, sheet.examSubjectId),
    entryState({ locked: exam.marksLocked, deadline: exam.marksDeadline, isAdmin: isAdmin(user), now, extensions, sheet }),
  ]));
}

/** The list on the marks page: my sheets, with how many students already have marks. */
export async function myMarkSheets(sdb: SchoolDb, user: MarksUser, examId: number) {
  const exam = await examForMarks(sdb, examId);
  if (!exam) return null;
  const pairs = await allowedPairs(sdb, user, exam);
  const entered = await sdb.mark.findMany({
    where: { examSubjectId: { in: [...new Set(pairs.map((p) => p.examSubject.id))] } },
    select: { examSubjectId: true, enrollment: { select: { sectionId: true } } },
  });
  const count = new Map<string, number>();
  for (const m of entered) count.set(`${m.enrollment.sectionId}:${m.examSubjectId}`, (count.get(`${m.enrollment.sectionId}:${m.examSubjectId}`) ?? 0) + 1);
  return {
    exam: { id: exam.id, name: exam.name, session: exam.session.name, marksLocked: exam.marksLocked, marksDeadline: exam.marksDeadline },
    sheets: pairs.map((p) => ({
      sectionId: p.section.id, section: p.section.name, class: p.section.class, classId: p.section.classId,
      examSubjectId: p.examSubject.id, subject: p.examSubject.subject, entered: count.get(`${p.section.id}:${p.examSubject.id}`) ?? 0,
    })),
  };
}

/** One sheet, or null when this user may not open it (or it doesn't exist in this school). */
export async function markSheet(sdb: SchoolDb, user: MarksUser, examId: number, sectionId: number, examSubjectId: number) {
  const exam = await examForMarks(sdb, examId);
  if (!exam) return null;
  const pair = (await allowedPairs(sdb, user, exam)).find((p) => p.section.id === sectionId && p.examSubject.id === examSubjectId);
  if (!pair) return null;
  const es = pair.examSubject;
  const [classSetup, enrollments, marks] = await Promise.all([
    sdb.classSubject.findMany({ where: { classId: es.classId, subjectId: es.subject.id }, select: { type: true, groupId: true } }),
    sdb.enrollment.findMany({
      where: { sessionId: exam.sessionId, sectionId },
      orderBy: { roll: "asc" },
      select: {
        id: true, roll: true, groupId: true, optionalSubjectId: true, status: true, ...ONLY_SELECT,
        electives: { select: { subjectId: true } },
        student: { select: { studentCode: true, nameBn: true, nameEn: true, religion: true } },
      },
    }),
    sdb.mark.findMany({ where: { examSubjectId: es.id, enrollment: { sectionId } }, select: { enrollmentId: true, written: true, mcq: true, practical: true, isAbsent: true, updatedAt: true } }),
  ]);
  const markOf = new Map(marks.map((m) => [m.enrollmentId, { written: text(m.written), mcq: text(m.mcq), practical: text(m.practical), isAbsent: m.isAbsent } as MarkEntry]));
  const setup = readSits(es.sits) ?? classSetup; // the exam's own copy of who sits it (T9.1)
  const students = enrollments
    .filter((e) => {
      // A student who left keeps their marks on the sheet, but isn't listed for new ones.
      // An irregular board candidate sits with the class, only in their own subjects.
      const sitting = e.status === "ACTIVE" || e.status === "IRREGULAR";
      if (!sitting && !markOf.has(e.id)) return false;
      return sitsSubject({ ...es.subject, irregularOnly: es.irregularOnly }, setup, { groupId: e.groupId, religion: e.student.religion, electives: e.electives.map((x) => x.subjectId), optionalSubjectId: e.optionalSubjectId, only: onlySubjects(e) });
    })
    .map((e) => ({
      enrollmentId: e.id, roll: e.roll, studentCode: e.student.studentCode, nameBn: e.student.nameBn, nameEn: e.student.nameEn,
      left: e.status !== "ACTIVE" && e.status !== "IRREGULAR", irregular: e.status === "IRREGULAR", mark: markOf.get(e.id) ?? null,
    }));
  const { subject, id, classId, examDate, irregularOnly, marksMode } = es;
  const split = { writtenFull: es.writtenFull, writtenPass: es.writtenPass, mcqFull: es.mcqFull, mcqPass: es.mcqPass, practicalFull: es.practicalFull, practicalPass: es.practicalPass };
  return {
    exam: { id: exam.id, name: exam.name, marksLocked: exam.marksLocked, marksDeadline: exam.marksDeadline },
    section: { id: pair.section.id, name: pair.section.name, class: pair.section.class },
    examSubject: { id, classId, examDate, subject, split, irregularOnly, marksMode },
    students,
  };
}
export type MarkSheet = NonNullable<Awaited<ReturnType<typeof markSheet>>>;

export type SaveMarksResult =
  | { ok: true; changed: number }
  | { ok: false; error: "notAllowed" | "locked" | "closed" | "student" }
  | { ok: false; error: "rows"; rows: Record<number, { error: string; part: MarkPart }> };

export async function saveMarks(
  sdb: SchoolDb, schoolId: number, user: MarksUser,
  input: { examId: number; sectionId: number; examSubjectId: number; rows: Record<number, RawMark> },
): Promise<SaveMarksResult> {
  const sheet = await markSheet(sdb, user, input.examId, input.sectionId, input.examSubjectId);
  if (!sheet) return { ok: false, error: "notAllowed" };
  if (sheet.exam.marksLocked) return { ok: false, error: "locked" };
  const state = (await sheetStates(sdb, user, sheet.exam, [{ sectionId: input.sectionId, examSubjectId: input.examSubjectId }], new Date())).get(sheetKey(input.sectionId, input.examSubjectId))!;
  if (!state.open) return { ok: false, error: state.why };
  const onSheet = new Map(sheet.students.map((s) => [s.enrollmentId, s]));
  const ids = Object.keys(input.rows).map(Number);
  if (ids.some((id) => !onSheet.has(id))) return { ok: false, error: "student" };

  const bad: Record<number, { error: string; part: MarkPart }> = {};
  const changes: { enrollmentId: number; mark: MarkEntry | null; was: MarkEntry | null }[] = [];
  for (const id of ids) {
    const r = parseMarkRow(input.rows[id], sheet.examSubject.split);
    if (!r.ok) {
      bad[id] = { error: r.error, part: r.part };
      continue;
    }
    const was = onSheet.get(id)!.mark;
    if (JSON.stringify(was) !== JSON.stringify(r.mark)) changes.push({ enrollmentId: id, mark: r.mark, was });
  }
  if (Object.keys(bad).length) return { ok: false, error: "rows", rows: bad };
  if (changes.length === 0) return { ok: true, changed: 0 };

  const dec = (v: string | null) => (v === null ? null : new Prisma.Decimal(v));
  await sdb.$transaction(async (tx) => {
    for (const c of changes) {
      const where = { examSubjectId_enrollmentId: { examSubjectId: input.examSubjectId, enrollmentId: c.enrollmentId } };
      if (c.mark === null) {
        await tx.mark.delete({ where });
        continue;
      }
      const data = { written: dec(c.mark.written), mcq: dec(c.mark.mcq), practical: dec(c.mark.practical), isAbsent: c.mark.isAbsent, enteredById: user.id };
      await tx.mark.upsert({ where, update: data, create: { schoolId, examSubjectId: input.examSubjectId, enrollmentId: c.enrollmentId, ...data } });
    }
    const label = (id: number) => {
      const s = onSheet.get(id)!;
      return `Roll ${s.roll} · ${s.nameEn} (${s.studentCode})`;
    };
    await audit(tx, {
      schoolId, userId: user.id, action: "MARKS", entity: "Mark",
      entityId: `${sheet.exam.name} / ${sheet.section.class.nameEn} ${sheet.section.name} / ${sheet.examSubject.subject.code}`,
      before: Object.fromEntries(changes.map((c) => [label(c.enrollmentId), markLabel(c.was)])),
      after: Object.fromEntries(changes.map((c) => [label(c.enrollmentId), markLabel(c.mark)])),
    });
  });
  return { ok: true, changed: changes.length };
}

/** ADMIN: lock (nobody can change marks) or unlock an exam's marks. */
export async function setMarksLocked(sdb: SchoolDb, schoolId: number, examId: number, locked: boolean, actorId: number) {
  const e = await sdb.exam.findUnique({ where: { id: examId }, select: { id: true, name: true, marksLocked: true } });
  if (!e) return { ok: false as const, error: "notFound" };
  if (e.marksLocked === locked) return { ok: true as const };
  await sdb.$transaction(async (tx) => {
    await tx.exam.update({ where: { id: examId }, data: { marksLocked: locked } });
    await audit(tx, { schoolId, userId: actorId, action: locked ? "LOCK" : "UNLOCK", entity: "Exam", entityId: examId, before: { marksLocked: e.marksLocked }, after: { marksLocked: locked, exam: e.name } });
  });
  return { ok: true as const };
}

export { markTotal };

export type UploadPreview =
  | { ok: false; error: string }
  | {
      ok: true;
      changes: { enrollmentId: number; roll: number; nameBn: string; nameEn: string; studentCode: string; before: string; after: string; raw: RawMark }[];
      unchanged: number;
      problems: { row: number; column?: string; error: string; part?: MarkPart; full?: number }[];
    };

/**
 * An uploaded marks file, checked against the sheet but not saved: what would change, and every
 * problem with its row (and column). Saving afterwards goes through saveMarks with the same rules.
 */
export async function previewMarksUpload(sdb: SchoolDb, user: MarksUser, input: { examId: number; sectionId: number; examSubjectId: number }, file: ArrayBuffer): Promise<UploadPreview> {
  const sheet = await markSheet(sdb, user, input.examId, input.sectionId, input.examSubjectId);
  if (!sheet) return { ok: false, error: "notAllowed" };
  if (sheet.exam.marksLocked) return { ok: false, error: "locked" };
  const state = (await sheetStates(sdb, user, sheet.exam, [{ sectionId: input.sectionId, examSubjectId: input.examSubjectId }], new Date())).get(sheetKey(input.sectionId, input.examSubjectId))!;
  if (!state.open) return { ok: false, error: state.why };
  const split = sheet.examSubject.split;
  const read = await readMarksWorkbook(file, { ...input, split }, sheet.students.map((s) => s.studentCode));
  if (!read.ok) return read;
  const byCode = new Map(sheet.students.map((s) => [s.studentCode, s]));
  const problems: { row: number; column?: string; error: string; part?: MarkPart; full?: number }[] = [...read.problems];
  const changes: Extract<UploadPreview, { ok: true }>["changes"] = [];
  let unchanged = 0;
  for (const [code, { raw, row }] of read.rows) {
    const s = byCode.get(code)!;
    const r = parseMarkRow(raw, split);
    if (!r.ok) {
      problems.push({ row, column: partColumn(split, r.part), error: r.error, part: r.part, full: split[`${r.part}Full`] });
      continue;
    }
    if (JSON.stringify(r.mark) === JSON.stringify(s.mark)) {
      unchanged++;
      continue;
    }
    changes.push({ enrollmentId: s.enrollmentId, roll: s.roll, nameBn: s.nameBn, nameEn: s.nameEn, studentCode: s.studentCode, before: markLabel(s.mark), after: markLabel(r.mark), raw });
  }
  problems.sort((a, b) => a.row - b.row);
  changes.sort((a, b) => a.roll - b.roll);
  return { ok: true, changes, unchanged, problems };
}
