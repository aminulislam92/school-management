// T2.23: students admitted to the wrong session (2027's class 6 entered in 2026) moved to the right
// one — the same class, section, group and subjects; only the session (and, if it is taken there,
// the roll) changes. The enrollment row itself moves, so the old session leaves no trace in the
// student's history (promotion's "detain" would record a false "not promoted"). Allowed only while
// nothing dated or graded is on record for it: money paid, marks, results, a board registration,
// attendance, homework checks, leave. Bills nobody paid a taka of are removed; one-time fees
// (admission, …) are made again in the new session at its rates, monthly ones come with its monthly
// bills. Always called with `sdb`.
import "server-only";
import { Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import { sessionTypeOf } from "@/server/academic/teachers";
import type { SchoolDb } from "@/server/db/school-db";
import { generateInvoices } from "@/server/fees/invoices";
import { TRANSPORT_FEE_TYPE } from "@/server/services/transport-fee";

export const SESSION_FIX_BLOCKS = ["payments", "marks", "results", "board", "attendance", "homework", "leaves"] as const;
export type SessionFixBlock = (typeof SESSION_FIX_BLOCKS)[number];

export type SessionFixRow = {
  enrollmentId: number;
  studentId: number;
  studentCode: string;
  nameBn: string;
  nameEn: string;
  section: string;
  roll: number;
  newRoll: number | null; // null: can't move
  problem: "already" | "blocked" | null;
  blocks: Partial<Record<SessionFixBlock, number>>;
  bills: number; // unpaid bills that would be removed
};

type Session = { id: number; name: string; type: "SCHOOL" | "COLLEGE"; startDate: Date };

const sessionSelect = { id: true, name: true, type: true, startDate: true } as const;

/** The bills a move removes: nobody paid a taka (no allocation at all, even a voided one), not the transport fee. */
function unpaidWhere(enrollmentIds: number[]) {
  return { enrollmentId: { in: enrollmentIds }, paidAmount: 0, status: "UNPAID" as const, allocations: { none: {} }, feeType: { nameEn: { not: TRANSPORT_FEE_TYPE.nameEn } } };
}

/** Per enrollment: what keeps it in its session. */
async function blocksOf(sdb: SchoolDb, ids: number[]): Promise<Map<number, Partial<Record<SessionFixBlock, number>>>> {
  const where = { enrollmentId: { in: ids } };
  const by = { by: ["enrollmentId"] as ["enrollmentId"], _count: { _all: true } as const };
  const [payments, marks, results, remarks, adjustments, board, attendance, homework, leaves] = await Promise.all([
    sdb.payment.groupBy({ ...by, where: { ...where, status: "VALID" } }),
    sdb.mark.groupBy({ ...by, where }),
    sdb.result.groupBy({ ...by, where }),
    sdb.resultRemark.groupBy({ ...by, where }),
    sdb.resultAdjustment.groupBy({ ...by, where }),
    sdb.boardCandidate.groupBy({ ...by, where }),
    sdb.attendance.groupBy({ ...by, where }),
    sdb.homeworkCheck.groupBy({ ...by, where }),
    sdb.studentLeave.groupBy({ ...by, where }),
  ]);
  const out = new Map<number, Partial<Record<SessionFixBlock, number>>>();
  const add = (rows: { enrollmentId: number; _count: { _all: number } }[], k: SessionFixBlock) => {
    for (const r of rows) {
      if (!r._count._all) continue;
      const m = out.get(r.enrollmentId) ?? {};
      m[k] = (m[k] ?? 0) + r._count._all;
      out.set(r.enrollmentId, m);
    }
  };
  add(payments, "payments");
  add(marks, "marks");
  add(results, "results");
  add(remarks, "results");
  add(adjustments, "results");
  add(board, "board");
  add(attendance, "attendance");
  add(homework, "homework");
  add(leaves, "leaves");
  return out;
}

/**
 * Rolls in the new session: the same one when it is free in that section there, else the next
 * after the highest used — in roll order, so the same students always get the same rolls.
 */
export function assignRolls(students: { enrollmentId: number; sectionId: number; roll: number }[], taken: { sectionId: number; roll: number }[]): Map<number, number> {
  const used = new Map<number, Set<number>>();
  for (const t of taken) used.set(t.sectionId, (used.get(t.sectionId) ?? new Set()).add(t.roll));
  const out = new Map<number, number>();
  const sorted = [...students].sort((a, b) => a.sectionId - b.sectionId || a.roll - b.roll || a.enrollmentId - b.enrollmentId);
  // first everyone whose roll is free keeps it, then the rest get the next numbers
  for (const s of sorted) {
    const set = used.get(s.sectionId) ?? new Set<number>();
    if (!set.has(s.roll)) {
      set.add(s.roll);
      used.set(s.sectionId, set);
      out.set(s.enrollmentId, s.roll);
    }
  }
  for (const s of sorted) {
    if (out.has(s.enrollmentId)) continue;
    const set = used.get(s.sectionId) ?? new Set<number>();
    const next = Math.max(0, ...set) + 1;
    set.add(next);
    used.set(s.sectionId, set);
    out.set(s.enrollmentId, next);
  }
  return out;
}

export type SessionFixSetup = { from: Session; to: Session; cls: { id: number; nameBn: string; nameEn: string }; rows: SessionFixRow[] };
export type SetupError = "session" | "sameSession" | "kind" | "class";

/** Everyone studying in the class in `from`, and what moving them to `to` would do. Nothing is written. */
export async function sessionFixSetup(sdb: SchoolDb, fromId: number, classId: number, toId: number): Promise<{ ok: true; setup: SessionFixSetup } | { ok: false; error: SetupError }> {
  const [from, to, cls] = await Promise.all([
    sdb.academicSession.findUnique({ where: { id: fromId }, select: sessionSelect }),
    sdb.academicSession.findUnique({ where: { id: toId }, select: sessionSelect }),
    sdb.schoolClass.findUnique({ where: { id: classId }, select: { id: true, nameBn: true, nameEn: true, level: true } }),
  ]);
  if (!from || !to) return { ok: false, error: "session" };
  if (from.id === to.id) return { ok: false, error: "sameSession" };
  if (from.type !== to.type) return { ok: false, error: "kind" };
  if (!cls || sessionTypeOf(cls.level) !== from.type) return { ok: false, error: "class" };
  const enrollments = await sdb.enrollment.findMany({
    where: { sessionId: from.id, classId, status: "ACTIVE", student: { status: "ACTIVE" } },
    orderBy: [{ section: { name: "asc" } }, { roll: "asc" }],
    select: {
      id: true, studentId: true, sectionId: true, roll: true, section: { select: { name: true } },
      student: { select: { studentCode: true, nameBn: true, nameEn: true, enrollments: { where: { sessionId: to.id }, select: { id: true } } } },
    },
  });
  const ids = enrollments.map((e) => e.id);
  const [blocks, bills, taken] = await Promise.all([
    blocksOf(sdb, ids),
    sdb.invoice.groupBy({ by: ["enrollmentId"], where: unpaidWhere(ids), _count: { _all: true } }),
    sdb.enrollment.findMany({ where: { sessionId: to.id, sectionId: { in: [...new Set(enrollments.map((e) => e.sectionId))] } }, select: { sectionId: true, roll: true } }),
  ]);
  const billCount = new Map(bills.map((b) => [b.enrollmentId, b._count._all]));
  const problemOf = (e: (typeof enrollments)[number]) => (e.student.enrollments.length ? "already" : blocks.has(e.id) ? "blocked" : null);
  const rolls = assignRolls(enrollments.filter((e) => !problemOf(e)).map((e) => ({ enrollmentId: e.id, sectionId: e.sectionId, roll: e.roll })), taken);
  const rows: SessionFixRow[] = enrollments.map((e) => ({
    enrollmentId: e.id,
    studentId: e.studentId,
    studentCode: e.student.studentCode,
    nameBn: e.student.nameBn,
    nameEn: e.student.nameEn,
    section: e.section.name,
    roll: e.roll,
    newRoll: rolls.get(e.id) ?? null,
    problem: problemOf(e),
    blocks: blocks.get(e.id) ?? {},
    bills: billCount.get(e.id) ?? 0,
  }));
  return { ok: true, setup: { from, to, cls: { id: cls.id, nameBn: cls.nameBn, nameEn: cls.nameEn }, rows } };
}

export type SessionFixResult = { ok: true; moved: number; billsRemoved: number; oneTimeRemoved: number; billsMade: number } | { ok: false; error: SetupError | "none" | "changed" };

/**
 * Moves the chosen students (each checked again: a student who can't move any more makes the whole
 * move refuse with "changed", so nobody is half-moved). One transaction for the move; one-time bills
 * are made again afterwards. `today` (Dhaka, YYYY-MM-DD) is what billing needs.
 */
export async function moveToSession(
  sdb: SchoolDb,
  schoolId: number,
  input: { fromId: number; classId: number; toId: number; enrollmentIds: number[] },
  actorId: number,
  today: string,
): Promise<SessionFixResult> {
  const chosen = [...new Set(input.enrollmentIds)];
  if (chosen.length === 0) return { ok: false, error: "none" };
  const s = await sessionFixSetup(sdb, input.fromId, input.classId, input.toId);
  if (!s.ok) return s;
  const { from, to, cls } = s.setup;
  const rows = s.setup.rows.filter((r) => chosen.includes(r.enrollmentId));
  if (rows.length !== chosen.length || rows.some((r) => r.problem)) return { ok: false, error: "changed" };

  // rolls for exactly these students (the preview assumed everyone who can move)
  const enrollments = await sdb.enrollment.findMany({ where: { id: { in: chosen } }, select: { id: true, sectionId: true, roll: true } });
  const taken = await sdb.enrollment.findMany({ where: { sessionId: to.id, sectionId: { in: [...new Set(enrollments.map((e) => e.sectionId))] } }, select: { sectionId: true, roll: true } });
  const rolls = assignRolls(enrollments.map((e) => ({ enrollmentId: e.id, sectionId: e.sectionId, roll: e.roll })), taken);
  const bills = await sdb.invoice.findMany({
    where: unpaidWhere(chosen),
    select: { id: true, enrollmentId: true, feeTypeId: true, periodMonth: true, examId: true, dueDate: true },
  });

  try {
    await sdb.$transaction(async (tx) => {
      await tx.invoice.deleteMany({ where: { id: { in: bills.map((b) => b.id) }, paidAmount: 0, allocations: { none: {} } } }); // lines go with them
      for (const r of rows) {
        const roll = rolls.get(r.enrollmentId)!;
        await tx.enrollment.update({ where: { id: r.enrollmentId }, data: { sessionId: to.id, roll } });
        await audit(tx, {
          schoolId, userId: actorId, action: "SESSION_FIX", entity: "Student", entityId: r.studentId,
          // both sides in one record, whole (a before/after pair drops what stayed the same)
          after: {
            fromSession: from.name, session: to.name, classBn: cls.nameBn, classEn: cls.nameEn, section: r.section,
            fromRoll: r.roll, roll, billsRemoved: bills.filter((b) => b.enrollmentId === r.enrollmentId).length,
          },
        });
      }
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { ok: false, error: "changed" };
    throw err;
  }

  // One-time fees again, in the new session at its rates (due no earlier than it starts).
  // Monthly fees: the new session's monthly bills. Exam fees: its exams'.
  let made = 0;
  const start = to.startDate.toISOString().slice(0, 10);
  const oneTime = new Map<string, { feeTypeId: number; dueDate: string; ids: Set<number> }>();
  for (const b of bills.filter((x) => x.examId === null && !x.periodMonth)) {
    const due = b.dueDate.toISOString().slice(0, 10);
    const dueDate = due < start ? start : due;
    const key = `${b.feeTypeId}:${dueDate}`;
    const g = oneTime.get(key) ?? { feeTypeId: b.feeTypeId, dueDate, ids: new Set<number>() };
    g.ids.add(b.enrollmentId);
    oneTime.set(key, g);
  }
  for (const g of oneTime.values()) {
    const r = await generateInvoices(sdb, schoolId, { sessionId: to.id, feeTypeId: g.feeTypeId, classIds: [cls.id], enrollmentIds: [...g.ids], period: { kind: "ONE_TIME", dueDate: g.dueDate } }, actorId, today);
    if (r.ok) made += r.made;
  }
  const oneTimeRemoved = bills.filter((x) => x.examId === null && !x.periodMonth).length;
  return { ok: true, moved: rows.length, billsRemoved: bills.length, oneTimeRemoved, billsMade: made };
}
