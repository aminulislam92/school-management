// T2.21: a student admitted to the wrong class (a class 9 student entered in class 6) moved to the
// right one — within the same session, by the same rules as admission (checkEnrollment). Editing
// keeps the class on purpose (moving up is promotion); this is the fix for a mistake.
// Allowed only while nothing class-bound is on record: money paid, marks, results, a board
// registration. Bills nobody has paid a taka of are removed and made again at the new class's rates
// (the same months); attendance, discounts, transport and leave stay with the student.
import "server-only";
import { Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { generateInvoices } from "@/server/fees/invoices";
import { TRANSPORT_FEE_TYPE } from "@/server/services/transport-fee";
import type { EnrollmentInput } from "./admission-schema";
import { checkEnrollment } from "./enrollment-check";

export const CLASS_FIX_BLOCKS = ["payments", "marks", "results", "board"] as const;
export type ClassFixBlock = (typeof CLASS_FIX_BLOCKS)[number];

type Place = { classId: number; classBn: string; classEn: string; section: string; roll: number; groupBn: string | null; groupEn: string | null };
export type ClassFixPlan = { from: Place; to: Place; rebill: number; examFees: number; kept: number };
export type ClassFixResult =
  | ({ ok: true } & ClassFixPlan & { made?: number })
  | { ok: false; field: string; code: string; blocks?: Partial<Record<ClassFixBlock, number>> };

const fail = (field: string, code: string, blocks?: Partial<Record<ClassFixBlock, number>>) => ({ ok: false as const, field, code, ...(blocks ? { blocks } : {}) });

/** The enrollment a correction changes: the current session's (else the newest), as editing does. */
async function current(sdb: SchoolDb, studentId: number) {
  return sdb.enrollment.findFirst({
    where: { studentId },
    orderBy: [{ session: { isCurrent: "desc" } }, { session: { startDate: "desc" } }, { id: "desc" }],
    select: {
      id: true, sessionId: true, classId: true, roll: true, status: true,
      class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, group: { select: { nameBn: true, nameEn: true } },
    },
  });
}

/** What keeps a student in their class: each, how many. */
export async function classFixBlocks(sdb: SchoolDb, enrollmentId: number): Promise<Partial<Record<ClassFixBlock, number>>> {
  const w = { enrollmentId };
  const [payments, marks, results, remarks, adjustments, board] = await Promise.all([
    sdb.payment.count({ where: { ...w, status: "VALID" } }),
    sdb.mark.count({ where: w }),
    sdb.result.count({ where: w }),
    sdb.resultRemark.count({ where: w }),
    sdb.resultAdjustment.count({ where: w }),
    sdb.boardCandidate.count({ where: w }),
  ]);
  const all: Record<ClassFixBlock, number> = { payments, marks, results: results + remarks + adjustments, board };
  return Object.fromEntries(Object.entries(all).filter(([, n]) => n > 0));
}

/** The bills a correction removes: nobody paid a taka (no allocation at all, even a voided one), not the transport fee. */
async function unpaidBills(sdb: SchoolDb, enrollmentId: number) {
  return sdb.invoice.findMany({
    where: { enrollmentId, paidAmount: 0, status: { in: ["UNPAID"] }, allocations: { none: {} }, feeType: { nameEn: { not: TRANSPORT_FEE_TYPE.nameEn } } },
    select: { id: true, feeTypeId: true, periodYear: true, periodMonth: true, examId: true, dueDate: true, feeType: { select: { frequency: true } } },
  });
}

async function placeOf(sdb: SchoolDb, check: Extract<Awaited<ReturnType<typeof checkEnrollment>>, { ok: true }>, roll: number): Promise<Place> {
  const [cls, group] = await Promise.all([
    sdb.schoolClass.findUniqueOrThrow({ where: { id: check.cls.id }, select: { nameBn: true, nameEn: true } }),
    check.groupId ? sdb.group.findUnique({ where: { id: check.groupId }, select: { nameBn: true, nameEn: true } }) : null,
  ]);
  return { classId: check.cls.id, classBn: cls.nameBn, classEn: cls.nameEn, section: check.section.name, roll, groupBn: group?.nameBn ?? null, groupEn: group?.nameEn ?? null };
}

/** Checks everything and says what would happen — nothing is written. */
export async function planClassFix(sdb: SchoolDb, studentId: number, en: EnrollmentInput): Promise<ClassFixResult> {
  const e = await current(sdb, studentId);
  if (!e || e.status !== "ACTIVE") return fail("form", "notFound");
  if (en.sessionId !== e.sessionId) return fail("enrollment.sessionId", "session");
  const blocks = await classFixBlocks(sdb, e.id);
  if (Object.keys(blocks).length) return fail("form", "blocked", blocks);
  const check = await checkEnrollment(sdb, en, { exceptEnrollmentId: e.id });
  if (!check.ok) return fail(check.field, check.code);
  if (check.cls.id === e.classId) return fail("enrollment.sectionId", "sameClass"); // same class: the ordinary edit does it
  const taken = await sdb.enrollment.findFirst({ where: { sessionId: e.sessionId, sectionId: check.section.id, roll: en.roll, id: { not: e.id } }, select: { id: true } });
  if (taken) return fail("enrollment.roll", "rollTaken");
  const bills = await unpaidBills(sdb, e.id);
  const examFees = bills.filter((b) => b.examId !== null).length;
  const kept = await sdb.invoice.count({ where: { enrollmentId: e.id, id: { notIn: bills.map((b) => b.id) }, status: { not: "CANCELLED" } } });
  return {
    ok: true,
    from: { classId: e.classId, classBn: e.class.nameBn, classEn: e.class.nameEn, section: e.section.name, roll: e.roll, groupBn: e.group?.nameBn ?? null, groupEn: e.group?.nameEn ?? null },
    to: await placeOf(sdb, check, en.roll),
    rebill: bills.length - examFees,
    examFees,
    kept,
  };
}

/** Moves the student, re-bills, audits. `today` (Dhaka, YYYY-MM-DD) bounds the months re-billed. */
export async function correctClass(sdb: SchoolDb, schoolId: number, studentId: number, en: EnrollmentInput, actorId: number, today: string): Promise<ClassFixResult> {
  const plan = await planClassFix(sdb, studentId, en);
  if (!plan.ok) return plan;
  const e = (await current(sdb, studentId))!;
  const check = await checkEnrollment(sdb, en, { exceptEnrollmentId: e.id });
  if (!check.ok) return fail(check.field, check.code);
  const bills = await unpaidBills(sdb, e.id);

  try {
    await sdb.$transaction(async (tx) => {
      await tx.invoice.deleteMany({ where: { id: { in: bills.map((b) => b.id) }, paidAmount: 0, allocations: { none: {} } } }); // lines go with them
      await tx.enrollment.update({ where: { id: e.id }, data: { classId: check.cls.id, sectionId: check.section.id, groupId: check.groupId, roll: en.roll, optionalSubjectId: en.optionalSubjectId } });
      await tx.enrollmentSubject.deleteMany({ where: { enrollmentId: e.id } });
      if (check.electiveRows.length) await tx.enrollmentSubject.createMany({ data: check.electiveRows.map((subjectId) => ({ schoolId, enrollmentId: e.id, subjectId })) });
      await audit(tx, {
        schoolId, userId: actorId, action: "CLASS_FIX", entity: "Student", entityId: studentId,
        // both sides in one record, whole: a before/after pair would drop what stayed the same (section "A" → "A")
        after: {
          fromClassBn: plan.from.classBn, fromClassEn: plan.from.classEn, fromSection: plan.from.section, fromRoll: plan.from.roll, fromGroupBn: plan.from.groupBn, fromGroupEn: plan.from.groupEn,
          classBn: plan.to.classBn, classEn: plan.to.classEn, section: plan.to.section, roll: plan.to.roll, groupBn: plan.to.groupBn, groupEn: plan.to.groupEn,
          billsRemade: plan.rebill, examFeesRemoved: plan.examFees,
        },
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return fail("enrollment.roll", "rollTaken");
    throw err;
  }

  // Bills again at the new class's rates: the same months (monthly fees) / the same due dates (one-time).
  // Exam fees belong to the old class's exams: not remade (the new class's exam fee bills them).
  let made = 0;
  const byFee = new Map<number, typeof bills>();
  for (const b of bills.filter((x) => x.examId === null)) byFee.set(b.feeTypeId, [...(byFee.get(b.feeTypeId) ?? []), b]);
  for (const [feeTypeId, list] of byFee) {
    const monthly = list.filter((b) => b.periodYear && b.periodMonth).map((b) => `${b.periodYear}-${String(b.periodMonth).padStart(2, "0")}`).sort();
    const base = { sessionId: e.sessionId, feeTypeId, classIds: [check.cls.id], enrollmentIds: [e.id] };
    if (monthly.length) {
      const r = await generateInvoices(sdb, schoolId, { ...base, period: { kind: "MONTHLY", from: monthly[0], to: monthly.at(-1)! } }, actorId, today);
      if (r.ok) made += r.made;
    }
    for (const b of list.filter((x) => !x.periodMonth)) {
      const r = await generateInvoices(sdb, schoolId, { ...base, period: { kind: "ONE_TIME", dueDate: b.dueDate.toISOString().slice(0, 10) } }, actorId, today);
      if (r.ok) made += r.made;
    }
  }
  return { ...plan, made };
}
