// Irregular SSC / HSC candidates (board exams). Always called with `sdb`.
//
// A candidate is a past student of the board class (class 10 for SSC, 12 for HSC) who sits the
// board exam again this year. The school keeps them on its own list with the board's details
// (kind, registration, the subjects they sit), bills its form fill-up fee and takes it at the fee
// counter (the usual receipt), follows the form to the board's result, and has them sit its own
// test / annual exams with the regulars, only in their subjects.
//
// For that they have an enrollment in the board class of this session with status IRREGULAR:
// the marks sheets and result processing include it (only their subjects, no merit place),
// while attendance, monthly fees, promotion and the class lists — which all look at ACTIVE
// enrollments — leave it out. A regular student of the class can be made irregular (their
// enrollment changes; removing them gives it back).
//
// Old curriculum (T8.8): besides the board class's subjects, a candidate may sit subjects the
// class no longer has — switched off, or of the board's stage but not in the class's setup
// (`old: true`). Then they have their own list even when their kind sits everything, and the
// school's exams get those subjects as "irregular only" (exams/irregular-subjects.ts).
import "server-only";
import { Prisma, type BoardCandidateKind, type BoardCandidateStage, type BoardExam } from "@prisma/client";
import { amountText } from "@/lib/money";
import { dateOnly } from "@/lib/dates";
import { audit } from "@/server/audit";
import { sessionTypeOf } from "@/server/academic/teachers";
import type { SchoolDb } from "@/server/db/school-db";
import { boardClassOf, candidateFee, candidateWarnings, nextIrregularRoll } from "@/server/services/board";
import { fitsLevel } from "@/server/academic/subject-schema";
import { addIrregularSubjectsToSession } from "@/server/exams/irregular-subjects";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { interpretSearch, searchWhere } from "@/server/students/list-query";
import type { CandidateInput } from "./board-schema";

export const STAGES = ["APPLIED", "FORM_FILLED", "ADMIT_CARD", "RESULT"] as const satisfies readonly BoardCandidateStage[];
/** The fee type the form fill-up fee is billed under (made the first time it's needed). */
export const FORM_FEE_TYPE = { nameBn: "ফরম পূরণ ফি (অনিয়মিত)", nameEn: "Board form fill-up fee (irregular)" } as const;

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; errors?: Record<string, string> };

// ── The setup: this year's session, the board class and what to pick from ──

/** The session, board class, its sections, subjects and the school's fee rules; null when the school has no such class. */
export async function boardSetup(sdb: SchoolDb, exam: BoardExam) {
  const classes = await sdb.schoolClass.findMany({ where: { isActive: true }, select: { id: true, nameBn: true, nameEn: true, level: true, order: true, hasGroups: true } });
  const cls = boardClassOf(exam, classes);
  if (!cls) return null;
  const type = sessionTypeOf(cls.level);
  const [session, sections, groups, rows, rules] = await Promise.all([
    sdb.academicSession.findFirst({ where: { type, isCurrent: true }, select: { id: true, name: true } }),
    sdb.section.findMany({ where: { classId: cls.id, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, groupId: true } }),
    sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
    sdb.classSubject.findMany({
      where: { classId: cls.id, subject: { isActive: true } },
      orderBy: { sortOrder: "asc" },
      select: { type: true, groupId: true, subject: { select: { id: true, code: true, nameBn: true, nameEn: true, religion: true, paperOf: { select: { id: true, code: true, nameBn: true, nameEn: true, religion: true } } } } },
    }),
    sdb.boardFeeRule.findMany({ where: { exam }, select: { kind: true, amount: true, perSubject: true } }),
  ]);
  // one row per subject as the board counts it: a paper → its two-paper parent
  const subjects = new Map<number, { id: number; code: string; nameBn: string; nameEn: string; religion: string | null; type: string; groupIds: (number | null)[]; old: boolean }>();
  for (const r of rows) {
    const s = r.subject.paperOf ?? r.subject;
    const had = subjects.get(s.id);
    if (had) had.groupIds.push(r.groupId);
    else subjects.set(s.id, { id: s.id, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, religion: s.religion, type: r.type, groupIds: [r.groupId], old: false });
  }
  // the old curriculum: switched-off subjects of this stage, and this stage's subjects the class
  // doesn't have (an "all stages" subject only when switched off — Bangla is everyone's)
  const others = await sdb.subject.findMany({
    where: { paperOfId: null, id: { notIn: [...subjects.keys()] } },
    orderBy: { code: "asc" },
    select: { id: true, code: true, nameBn: true, nameEn: true, religion: true, stage: true, isActive: true },
  });
  for (const s of others) {
    if (!fitsLevel(s.stage, cls.level) || (s.isActive && s.stage === "ALL")) continue;
    subjects.set(s.id, { id: s.id, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, religion: s.religion, type: s.religion ? "RELIGION" : "COMPULSORY", groupIds: [null], old: true });
  }
  return {
    exam, cls, session, sections, groups,
    subjects: [...subjects.values()],
    rules: Object.fromEntries(rules.map((r) => [r.kind, { amount: amountText(r.amount), perSubject: amountText(r.perSubject) }])) as Partial<Record<BoardCandidateKind, { amount: string; perSubject: string }>>,
  };
}
export type BoardSetup = NonNullable<Awaited<ReturnType<typeof boardSetup>>>;

/** The subjects a candidate can pick: the board class's, of their group and their religion. */
export const subjectsFor = (setup: BoardSetup, groupId: number | null, religion: string) =>
  setup.subjects.filter((s) => s.groupIds.some((g) => g === null || g === groupId) && (s.type !== "RELIGION" || s.religion === null || s.religion === religion));

// ── Finding who to add ─────────────────────────────────────────────────

/**
 * Students of the board class (any year) matching the search box (Student ID, guardian mobile,
 * roll, name), newest first, with what can be done: add (a past student), convert (a regular of
 * this session's board class), or why not.
 */
export async function findForBoard(sdb: SchoolDb, setup: BoardSetup, raw: string) {
  const search = searchWhere(interpretSearch(raw));
  if (!search || !setup.session) return [];
  const found = await sdb.enrollment.findMany({
    where: { AND: [search, { classId: setup.cls.id }] },
    orderBy: [{ session: { startDate: "desc" } }, { id: "desc" }],
    take: 40,
    select: {
      studentId: true, roll: true, groupId: true,
      session: { select: { name: true } }, section: { select: { name: true } },
      student: { select: { studentCode: true, nameBn: true, nameEn: true, fatherName: true, status: true, photoUrl: true } },
    },
  });
  const seen = new Set<number>();
  const rows = found.filter((e) => !seen.has(e.studentId) && seen.add(e.studentId)).slice(0, 15);
  const now = await sdb.enrollment.findMany({
    where: { sessionId: setup.session.id, studentId: { in: rows.map((r) => r.studentId) } },
    select: { studentId: true, classId: true, status: true },
  });
  return rows.map((r) => {
    const cur = now.find((n) => n.studentId === r.studentId);
    const can = !cur ? "add" : cur.classId === setup.cls.id && cur.status === "ACTIVE" ? "convert" : cur.status === "IRREGULAR" ? "already" : "otherClass";
    return { studentId: r.studentId, ...r.student, lastSession: r.session.name, lastSection: r.section.name, lastRoll: r.roll, can };
  });
}

/** One student as the add form starts: who they are and their last enrollment in the board class. */
export async function studentForBoard(sdb: SchoolDb, setup: BoardSetup, studentId: number) {
  const s = await sdb.student.findUnique({
    where: { id: studentId },
    select: {
      id: true, studentCode: true, nameBn: true, nameEn: true, religion: true, status: true, fatherName: true, motherName: true, photoUrl: true,
      enrollments: {
        where: { classId: setup.cls.id },
        orderBy: [{ session: { startDate: "desc" } }, { id: "desc" }],
        take: 1,
        select: { id: true, sessionId: true, sectionId: true, groupId: true, optionalSubjectId: true, status: true, session: { select: { name: true } }, electives: { select: { subjectId: true } } },
      },
    },
  });
  if (!s || s.enrollments.length === 0) return null;
  return { ...s, last: s.enrollments[0] };
}

// ── Adding, editing, removing ──────────────────────────────────────────

async function checkIds(sdb: SchoolDb, setup: BoardSetup, input: CandidateInput) {
  const section = setup.sections.find((x) => x.id === input.sectionId);
  if (!section) return { error: "sectionId", code: "section" };
  const known = new Set(setup.subjects.map((x) => x.id));
  if (input.subjectIds.some((id) => !known.has(id))) return { error: "subjectIds", code: "subjects" };
  return null;
}

/**
 * Put a student on the list: a past student gets an IRREGULAR enrollment in this session's
 * board class (their group, electives and 4th subject as last time; roll 901 …); a regular of the
 * class this session has their enrollment turned IRREGULAR. One transaction, one audit row.
 */
export async function addCandidate(sdb: SchoolDb, schoolId: number, exam: BoardExam, studentId: number, input: CandidateInput, actorId: number): Promise<Result<{ id: number }>> {
  const setup = await boardSetup(sdb, exam);
  if (!setup?.session) return { ok: false, error: "noSession" };
  const session = setup.session;
  const s = await studentForBoard(sdb, setup, studentId);
  if (!s) return { ok: false, error: "notBoardClass" };
  const bad = await checkIds(sdb, setup, input);
  if (bad) return { ok: false, error: "fields", errors: { [bad.error]: bad.code } };
  const cur = await sdb.enrollment.findFirst({ where: { studentId, sessionId: session.id }, select: { id: true, classId: true, status: true, sectionId: true } });
  if (cur && !(cur.classId === setup.cls.id && cur.status === "ACTIVE")) return { ok: false, error: cur.status === "IRREGULAR" ? "already" : "otherClass" };

  try {
    const id = await sdb.$transaction(async (tx) => {
      let enrollmentId: number;
      if (cur) {
        await tx.enrollment.update({ where: { id: cur.id }, data: { status: "IRREGULAR" } });
        enrollmentId = cur.id;
      } else {
        const taken = await tx.enrollment.findMany({ where: { sessionId: session.id, sectionId: input.sectionId }, select: { roll: true } });
        const e = await tx.enrollment.create({
          data: {
            schoolId, studentId, sessionId: session.id, classId: setup.cls.id, sectionId: input.sectionId, status: "IRREGULAR",
            roll: nextIrregularRoll(taken.map((t) => t.roll)), groupId: s.last.groupId, optionalSubjectId: s.last.optionalSubjectId,
          },
        });
        if (s.last.electives.length) await tx.enrollmentSubject.createMany({ data: s.last.electives.map((x) => ({ schoolId, enrollmentId: e.id, subjectId: x.subjectId })) });
        enrollmentId = e.id;
      }
      const c = await tx.boardCandidate.create({
        data: {
          schoolId, enrollmentId, exam, examYear: input.examYear, kind: input.kind, prevYear: input.prevYear, prevRoll: input.prevRoll, prevGpa: input.prevGpa,
          regNo: input.regNo, regSession: input.regSession, allSubjects: input.allSubjects, feeAmount: input.feeAmount, note: input.note, convertedFromRegular: !!cur,
          subjects: { create: input.subjectIds.map((subjectId) => ({ schoolId, subjectId })) },
        },
      });
      await audit(tx, {
        schoolId, userId: actorId, action: "CREATE", entity: "BoardCandidate", entityId: c.id,
        after: { student: s.studentCode, exam, examYear: input.examYear, kind: input.kind, subjects: subjectCodes(setup, input), fee: input.feeAmount, converted: !!cur },
      });
      await addIrregularSubjectsToSession(tx, session.id, setup.cls.id); // old-curriculum subjects into this session's exams
      return c.id;
    });
    return { ok: true, id };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, error: "already" };
    throw e;
  }
}

const subjectCodes = (setup: BoardSetup, input: { allSubjects: boolean; subjectIds: number[] }) =>
  input.allSubjects ? "ALL" : input.subjectIds.map((id) => setup.subjects.find((s) => s.id === id)?.code ?? id).sort().join(", ");

/** Change a candidate's details. A billed, unpaid fee follows the new amount; a paid one can't go below what was paid. */
export async function updateCandidate(sdb: SchoolDb, schoolId: number, id: number, input: CandidateInput, actorId: number): Promise<Result> {
  const c = await sdb.boardCandidate.findUnique({
    where: { id },
    select: {
      id: true, exam: true, examYear: true, kind: true, prevYear: true, prevRoll: true, prevGpa: true, regNo: true, regSession: true, allSubjects: true, feeAmount: true, note: true, invoiceId: true,
      subjects: { select: { subjectId: true } },
      enrollment: { select: { id: true, sessionId: true, sectionId: true } },
    },
  });
  if (!c) return { ok: false, error: "notFound" };
  const setup = await boardSetup(sdb, c.exam);
  if (!setup) return { ok: false, error: "notFound" };
  const bad = await checkIds(sdb, setup, input);
  if (bad) return { ok: false, error: "fields", errors: { [bad.error]: bad.code } };
  const invoice = c.invoiceId ? await sdb.invoice.findUnique({ where: { id: c.invoiceId }, select: { id: true, status: true, paidAmount: true, totalAmount: true } }) : null;
  if (invoice && invoice.status !== "CANCELLED" && toPaisa(input.feeAmount) < toPaisa(amountText(invoice.paidAmount))) return { ok: false, error: "fields", errors: { feeAmount: "belowPaid" } };

  const before = {
    examYear: c.examYear, kind: c.kind, prevYear: c.prevYear, prevRoll: c.prevRoll, prevGpa: c.prevGpa ? amountText(c.prevGpa) : null, regNo: c.regNo, regSession: c.regSession,
    subjects: subjectCodes(setup, { allSubjects: c.allSubjects, subjectIds: c.subjects.map((x) => x.subjectId) }), fee: amountText(c.feeAmount), note: c.note, sectionId: c.enrollment.sectionId,
  };
  const after = {
    examYear: input.examYear, kind: input.kind, prevYear: input.prevYear, prevRoll: input.prevRoll, prevGpa: input.prevGpa, regNo: input.regNo, regSession: input.regSession,
    subjects: subjectCodes(setup, input), fee: input.feeAmount, note: input.note, sectionId: input.sectionId,
  };
  await sdb.$transaction(async (tx) => {
    await tx.boardCandidate.update({
      where: { id },
      data: {
        examYear: input.examYear, kind: input.kind, prevYear: input.prevYear, prevRoll: input.prevRoll, prevGpa: input.prevGpa, regNo: input.regNo, regSession: input.regSession,
        allSubjects: input.allSubjects, feeAmount: input.feeAmount, note: input.note,
      },
    });
    await tx.boardCandidateSubject.deleteMany({ where: { candidateId: id } });
    if (input.subjectIds.length) await tx.boardCandidateSubject.createMany({ data: input.subjectIds.map((subjectId) => ({ schoolId, candidateId: id, subjectId })) });
    if (input.sectionId !== c.enrollment.sectionId) {
      const taken = await tx.enrollment.findMany({ where: { sessionId: c.enrollment.sessionId, sectionId: input.sectionId }, select: { roll: true } });
      await tx.enrollment.update({ where: { id: c.enrollment.id }, data: { sectionId: input.sectionId, roll: nextIrregularRoll(taken.map((t) => t.roll)) } });
    }
    if (invoice && invoice.status !== "CANCELLED" && toPaisa(input.feeAmount) !== toPaisa(amountText(invoice.totalAmount))) await refee(tx, invoice, input.feeAmount, actorId);
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "BoardCandidate", entityId: id, before, after });
    await addIrregularSubjectsToSession(tx, c.enrollment.sessionId, setup.cls.id);
  });
  return { ok: true };
}

type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];

/** The billed fee follows a new amount: its one line and total change; paid / partly paid as before. */
async function refee(tx: Tx, invoice: { id: number; paidAmount: Prisma.Decimal }, amount: string, actorId: number) {
  const line = await tx.invoiceLine.findFirst({ where: { invoiceId: invoice.id, type: "FEE" }, select: { id: true } });
  if (line) await tx.invoiceLine.update({ where: { id: line.id }, data: { amount, createdById: actorId } });
  const paid = toPaisa(amountText(invoice.paidAmount));
  const total = toPaisa(amount);
  await tx.invoice.update({ where: { id: invoice.id }, data: { totalAmount: amount, status: paid === 0 ? "UNPAID" : paid >= total ? "PAID" : "PARTIAL" } });
}

/** Bill the form fill-up fee on the candidate's enrollment (once); it is then taken at the fee counter. */
export async function billCandidate(sdb: SchoolDb, schoolId: number, id: number, dueDate: string, actorId: number): Promise<Result<{ invoiceId: number; enrollmentId: number }>> {
  const c = await sdb.boardCandidate.findUnique({ where: { id }, select: { id: true, exam: true, examYear: true, feeAmount: true, invoiceId: true, enrollment: { select: { id: true, sessionId: true, student: { select: { studentCode: true } } } } } });
  if (!c) return { ok: false, error: "notFound" };
  if (c.invoiceId) return { ok: false, error: "billed" };
  if (toPaisa(amountText(c.feeAmount)) <= 0) return { ok: false, error: "noFee" };
  const title = `${c.exam === "SSC" ? "এসএসসি" : "এইচএসসি"} ${c.examYear} — ${FORM_FEE_TYPE.nameBn}`;
  const invoiceId = await sdb.$transaction(async (tx) => {
    const type =
      (await tx.feeType.findFirst({ where: { nameEn: FORM_FEE_TYPE.nameEn }, select: { id: true } })) ??
      (await tx.feeType.create({ data: { schoolId, nameBn: FORM_FEE_TYPE.nameBn, nameEn: FORM_FEE_TYPE.nameEn, frequency: "ONE_TIME" }, select: { id: true } }));
    const amount = amountText(c.feeAmount);
    const inv = await tx.invoice.create({
      data: {
        schoolId, enrollmentId: c.enrollment.id, sessionId: c.enrollment.sessionId, feeTypeId: type.id, title, dueDate: dateOnly(dueDate), totalAmount: amount,
        lines: { create: [{ type: "FEE", description: title, amount, createdById: actorId }] },
      },
    });
    // only once: two clicks at the same moment, one bill
    const took = await tx.boardCandidate.updateMany({ where: { id, invoiceId: null }, data: { invoiceId: inv.id } });
    if (took.count !== 1) throw new Billed();
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Invoice", entityId: inv.id, after: { student: c.enrollment.student.studentCode, title, amount, dueDate } });
    return inv.id;
  }).catch((e) => {
    if (e instanceof Billed) return null;
    throw e;
  });
  return invoiceId ? { ok: true, invoiceId, enrollmentId: c.enrollment.id } : { ok: false, error: "billed" };
}
class Billed extends Error {}

/** Where the form stands (any step, back too: a mistake is undone the same way). */
export async function setStage(sdb: SchoolDb, schoolId: number, id: number, stage: BoardCandidateStage, actorId: number): Promise<Result> {
  const c = await sdb.boardCandidate.findUnique({ where: { id }, select: { stage: true } });
  if (!c) return { ok: false, error: "notFound" };
  if (c.stage === stage) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.boardCandidate.update({ where: { id }, data: { stage } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "BoardCandidate", entityId: id, before: { stage: c.stage }, after: { stage } });
  });
  return { ok: true };
}

/** The board's result: passed (with GPA) or failed; the form is then done. */
export async function saveBoardResult(sdb: SchoolDb, schoolId: number, id: number, r: { passed: boolean; gpa: string | null }, actorId: number): Promise<Result> {
  const c = await sdb.boardCandidate.findUnique({ where: { id }, select: { stage: true, boardPassed: true, boardGpa: true } });
  if (!c) return { ok: false, error: "notFound" };
  await sdb.$transaction(async (tx) => {
    await tx.boardCandidate.update({ where: { id }, data: { boardPassed: r.passed, boardGpa: r.gpa, stage: "RESULT" } });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "BoardCandidate", entityId: id,
      before: { boardPassed: c.boardPassed, boardGpa: c.boardGpa ? amountText(c.boardGpa) : null, stage: c.stage }, after: { boardPassed: r.passed, boardGpa: r.gpa, stage: "RESULT" },
    });
  });
  return { ok: true };
}

/**
 * Take a candidate off the list — only while nothing hangs on them (no marks, nothing paid). An
 * unpaid bill is cancelled; a regular who was made irregular studies on as before; a past
 * student's enrollment made for this goes (or, with a cancelled bill on it, is marked LEFT).
 */
export async function removeCandidate(sdb: SchoolDb, schoolId: number, id: number, actorId: number): Promise<Result> {
  const c = await sdb.boardCandidate.findUnique({
    where: { id },
    select: { id: true, exam: true, examYear: true, invoiceId: true, convertedFromRegular: true, enrollment: { select: { id: true, student: { select: { studentCode: true } }, _count: { select: { marks: true, payments: true, results: true } } } } },
  });
  if (!c) return { ok: false, error: "notFound" };
  const n = c.enrollment._count;
  if (n.marks > 0 || n.payments > 0 || n.results > 0) return { ok: false, error: "inUse" };
  const invoice = c.invoiceId ? await sdb.invoice.findUnique({ where: { id: c.invoiceId }, select: { id: true, paidAmount: true, status: true } }) : null;
  if (invoice && toPaisa(amountText(invoice.paidAmount)) > 0) return { ok: false, error: "inUse" };
  await sdb.$transaction(async (tx) => {
    if (invoice && invoice.status !== "CANCELLED") await tx.invoice.update({ where: { id: invoice.id }, data: { status: "CANCELLED" } });
    await tx.boardCandidate.delete({ where: { id } });
    const otherInvoices = await tx.invoice.count({ where: { enrollmentId: c.enrollment.id } });
    if (c.convertedFromRegular) await tx.enrollment.update({ where: { id: c.enrollment.id }, data: { status: "ACTIVE" } });
    else if (otherInvoices > 0) await tx.enrollment.update({ where: { id: c.enrollment.id }, data: { status: "LEFT" } });
    else await tx.enrollment.delete({ where: { id: c.enrollment.id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "BoardCandidate", entityId: id, before: { student: c.enrollment.student.studentCode, exam: c.exam, examYear: c.examYear } });
  });
  return { ok: true };
}

/** The school's fee for each kind of candidate (base + per subject); an empty row removes the rule. */
export async function saveFeeRules(sdb: SchoolDb, schoolId: number, exam: BoardExam, rules: Partial<Record<BoardCandidateKind, { amount: string; perSubject: string } | null>>, actorId: number): Promise<Result> {
  const old = await sdb.boardFeeRule.findMany({ where: { exam }, select: { kind: true, amount: true, perSubject: true } });
  const view = (rs: { kind: string; amount: string; perSubject: string }[]) => Object.fromEntries(rs.map((r) => [r.kind, `${r.amount}+${r.perSubject}`]));
  await sdb.$transaction(async (tx) => {
    for (const [kind, r] of Object.entries(rules) as [BoardCandidateKind, { amount: string; perSubject: string } | null][]) {
      if (r === null) await tx.boardFeeRule.deleteMany({ where: { exam, kind } });
      else await tx.boardFeeRule.upsert({ where: { schoolId_exam_kind: { schoolId, exam, kind } }, create: { schoolId, exam, kind, ...r }, update: r });
    }
    const now = await tx.boardFeeRule.findMany({ where: { exam }, select: { kind: true, amount: true, perSubject: true } });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "BoardFeeRule", entityId: exam,
      before: view(old.map((r) => ({ kind: r.kind, amount: amountText(r.amount), perSubject: amountText(r.perSubject) }))),
      after: view(now.map((r) => ({ kind: r.kind, amount: amountText(r.amount), perSubject: amountText(r.perSubject) }))),
    });
  });
  return { ok: true };
}

/** The fee a new candidate starts with: the school's rule for the kind. */
export const startingFee = (setup: BoardSetup, kind: BoardCandidateKind, allSubjects: boolean, subjects: number) => candidateFee(setup.rules[kind] ?? null, allSubjects, subjects);

// ── The list and one candidate ─────────────────────────────────────────

export type CandidateFilter = { examYear: number | null; kind: BoardCandidateKind | null; stage: BoardCandidateStage | null; fee: "due" | "paid" | null; q: string };

const LIST_SELECT = {
  id: true, exam: true, examYear: true, kind: true, prevYear: true, prevRoll: true, regNo: true, regSession: true, allSubjects: true, stage: true, feeAmount: true, invoiceId: true,
  boardPassed: true, boardGpa: true, prevGpa: true, note: true, convertedFromRegular: true, createdAt: true,
  subjects: { select: { subject: { select: { id: true, code: true, nameBn: true, nameEn: true } } } },
  enrollment: {
    select: {
      id: true, roll: true, optionalSubjectId: true, sectionId: true, groupId: true, section: { select: { name: true } }, group: { select: { nameBn: true, nameEn: true } },
      session: { select: { name: true } },
      student: {
        select: {
          id: true, studentCode: true, nameBn: true, nameEn: true, fatherName: true, motherName: true, dateOfBirth: true, photoUrl: true, religion: true,
          guardians: { where: { isPrimary: true }, take: 1, select: { guardian: { select: { name: true, phone: true } } } },
        },
      },
    },
  },
} as const;

/** The candidates of one board exam, with their fee (billed, paid) and the warnings to look at. */
export async function listCandidates(sdb: SchoolDb, exam: BoardExam, f: CandidateFilter) {
  const search = f.q ? searchWhere(interpretSearch(f.q)) : undefined;
  const rows = await sdb.boardCandidate.findMany({
    where: {
      exam,
      ...(f.examYear ? { examYear: f.examYear } : {}),
      ...(f.kind ? { kind: f.kind } : {}),
      ...(f.stage ? { stage: f.stage } : {}),
      ...(search ? { enrollment: search } : {}),
    },
    orderBy: [{ examYear: "desc" }, { enrollment: { section: { name: "asc" } } }, { enrollment: { roll: "asc" } }],
    select: LIST_SELECT,
  });
  const invoices = await sdb.invoice.findMany({ where: { id: { in: rows.map((r) => r.invoiceId).filter((x): x is number => x !== null) } }, select: { id: true, totalAmount: true, paidAmount: true, status: true } });
  const out = rows.map((r) => {
    const inv = invoices.find((i) => i.id === r.invoiceId) ?? null;
    const fee = inv && inv.status !== "CANCELLED"
      ? { billed: true, total: amountText(inv.totalAmount), paid: amountText(inv.paidAmount), due: fromPaisa(Math.max(0, toPaisa(amountText(inv.totalAmount)) - toPaisa(amountText(inv.paidAmount)))) }
      : { billed: false, total: amountText(r.feeAmount), paid: "0.00", due: amountText(r.feeAmount) };
    const subjectIds = r.subjects.map((s) => s.subject.id);
    const fourth = r.enrollment.optionalSubjectId;
    return {
      ...r,
      feeAmount: amountText(r.feeAmount),
      prevGpa: r.prevGpa ? amountText(r.prevGpa) : null,
      boardGpa: r.boardGpa ? amountText(r.boardGpa) : null,
      fee,
      warnings: candidateWarnings({ kind: r.kind, examYear: r.examYear, prevYear: r.prevYear, allSubjects: r.allSubjects, subjectIds, fourthId: fourth, regNo: r.regNo }),
    };
  });
  return f.fee ? out.filter((r) => (f.fee === "paid" ? r.fee.billed && r.fee.due === "0.00" : r.fee.due !== "0.00")) : out;
}
export type CandidateRow = Awaited<ReturnType<typeof listCandidates>>[number];

/** One candidate (the edit page). */
export async function candidateDetail(sdb: SchoolDb, id: number) {
  const r = await sdb.boardCandidate.findUnique({ where: { id }, select: LIST_SELECT });
  if (!r) return null;
  const rows = await listCandidates(sdb, r.exam, { examYear: r.examYear, kind: null, stage: null, fee: null, q: "" });
  return rows.find((x) => x.id === id) ?? null;
}

/** The years on the list (newest first), for the year filter. */
export async function candidateYears(sdb: SchoolDb, exam: BoardExam) {
  const rows = await sdb.boardCandidate.groupBy({ by: ["examYear"], where: { exam }, _count: { _all: true }, orderBy: { examYear: "desc" } });
  return rows.map((r) => ({ year: r.examYear, count: r._count._all }));
}
