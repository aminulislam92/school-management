// npm run test:db — T2.23: students admitted to the wrong session moved to the right one: the
// enrollment itself moves (class, section, subjects kept), the roll kept when free, what blocks a
// student, unpaid bills removed and one-time fees made again at the new session's rates.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { assignRolls, moveToSession, sessionFixSetup } from "./session-correction";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SFX ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance", "fees", "exams"] } })).id;
  actor = (await db.user.create({ data: { email: `sfx-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `sfx-${run}`, nameBn: "সেশন", nameEn: "Session School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `sfx-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  const session = async (name: string, start: string, end: string, isCurrent = false) =>
    (await db.academicSession.create({ data: { schoolId: S, name, type: "SCHOOL", isCurrent, startDate: new Date(start), endDate: new Date(end) } })).id;
  id.s2026 = await session("2026", "2026-01-01", "2026-12-31", true);
  id.s2027 = await session("2027", "2027-01-01", "2027-12-31");
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.sixA = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  id.admission = (await db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn: "Admission Fee" } })).id;
  id.tuition = (await db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn: "Monthly Tuition" } })).id;
  await db.feeStructure.createMany({
    data: [
      { schoolId: S, sessionId: id.s2026, classId: id.six, feeTypeId: id.admission, amount: "1500" },
      { schoolId: S, sessionId: id.s2027, classId: id.six, feeTypeId: id.admission, amount: "2000" },
    ],
  });
  let n = 0;
  const student = async (sessionId: number, roll: number) => {
    n++;
    const st = await db.student.create({ data: { schoolId: S, studentCode: `SFX${run}${n}`, nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-12-20") } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId, classId: id.six, sectionId: id.sixA, roll } })).id;
  };
  // wrongly in 2026: rolls 1, 2, 3, 4; already in 2027: roll 2 (someone else)
  id.w1 = await student(id.s2026, 1);
  id.w2 = await student(id.s2026, 2);
  id.w3 = await student(id.s2026, 3); // has attendance: blocked
  id.w4 = await student(id.s2026, 4); // has paid: blocked
  id.ok2027 = await student(id.s2027, 2);
  const bill = (enrollmentId: number, feeTypeId: number, extra: object) =>
    db.invoice.create({ data: { schoolId: S, enrollmentId, sessionId: id.s2026, feeTypeId, title: "x", dueDate: new Date("2026-12-25"), totalAmount: "1500", lines: { create: [{ type: "FEE", description: "fee", amount: "1500" }] }, ...extra } });
  id.bill1 = (await bill(id.w1, id.admission, {})).id;
  id.bill1m = (await bill(id.w1, id.tuition, { periodYear: 2026, periodMonth: 12 })).id;
  await db.attendance.create({ data: { schoolId: S, enrollmentId: id.w3, date: new Date("2026-12-28"), status: "PRESENT" } });
  const paid = await bill(id.w4, id.admission, {});
  await db.payment.create({ data: { schoolId: S, enrollmentId: id.w4, receiptNo: `R${run}`, amount: "100", method: "CASH", paidAt: new Date(), status: "VALID", collectedById: actor, allocations: { create: [{ invoiceId: paid.id, amount: "100" }] } } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.attendance.deleteMany({ where });
  await db.paymentAllocation.deleteMany({ where: { payment: where } });
  await db.payment.deleteMany({ where });
  await db.invoice.deleteMany({ where });
  await db.feeStructure.deleteMany({ where });
  await db.schoolCounter.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.smsTemplate.deleteMany({ where });
  await db.leaveType.deleteMany({ where });
  await db.feeType.deleteMany({ where });
  await db.group.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("assignRolls", () => {
  it("keeps free rolls, gives the rest the next numbers", () => {
    const r = assignRolls([{ enrollmentId: 1, sectionId: 9, roll: 1 }, { enrollmentId: 2, sectionId: 9, roll: 2 }, { enrollmentId: 3, sectionId: 9, roll: 3 }], [{ sectionId: 9, roll: 2 }]);
    expect([...r.entries()].sort()).toEqual([[1, 1], [2, 4], [3, 3]]);
  });
});

describe("session correction", () => {
  it("refuses the same session", async () => {
    expect(await sessionFixSetup(sdb(), id.s2026, id.six, id.s2026)).toEqual({ ok: false, error: "sameSession" });
  });

  it("shows who can move, the new rolls, and why the others can't", async () => {
    const s = await sessionFixSetup(sdb(), id.s2026, id.six, id.s2027);
    if (!s.ok) throw new Error(s.error);
    const by = (e: number) => s.setup.rows.find((r) => r.enrollmentId === e)!;
    expect(by(id.w1)).toMatchObject({ problem: null, roll: 1, newRoll: 1, bills: 2 });
    expect(by(id.w2)).toMatchObject({ problem: null, roll: 2, newRoll: 3 }); // 2 is taken in 2027; 1 keeps, so the next is 3
    expect(by(id.w3)).toMatchObject({ problem: "blocked", newRoll: null, blocks: { attendance: 1 } });
    expect(by(id.w4)).toMatchObject({ problem: "blocked", blocks: { payments: 1 } });
  });

  it("refuses a blocked student, and nobody moves", async () => {
    expect(await moveToSession(sdb(), S, { fromId: id.s2026, classId: id.six, toId: id.s2027, enrollmentIds: [id.w1, id.w3] }, actor, "2026-12-31")).toEqual({ ok: false, error: "changed" });
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: id.w1 } })).sessionId).toBe(id.s2026);
    expect(await moveToSession(sdb(), S, { fromId: id.s2026, classId: id.six, toId: id.s2027, enrollmentIds: [] }, actor, "2026-12-31")).toEqual({ ok: false, error: "none" });
  });

  it("moves the enrollment itself, removes unpaid bills, makes the admission fee again at the new rate", async () => {
    const r = await moveToSession(sdb(), S, { fromId: id.s2026, classId: id.six, toId: id.s2027, enrollmentIds: [id.w1, id.w2] }, actor, "2026-12-31");
    expect(r).toEqual({ ok: true, moved: 2, billsRemoved: 2, oneTimeRemoved: 1, billsMade: 1 });
    const e1 = await db.enrollment.findUniqueOrThrow({ where: { id: id.w1 } });
    const e2 = await db.enrollment.findUniqueOrThrow({ where: { id: id.w2 } });
    expect([e1.sessionId, e1.roll, e1.classId, e1.sectionId]).toEqual([id.s2027, 1, id.six, id.sixA]);
    expect([e2.sessionId, e2.roll]).toEqual([id.s2027, 3]);
    expect(await db.invoice.count({ where: { id: { in: [id.bill1, id.bill1m] } } })).toBe(0);
    const remade = await db.invoice.findMany({ where: { enrollmentId: id.w1 }, select: { sessionId: true, feeTypeId: true, totalAmount: true, dueDate: true } });
    expect(remade).toHaveLength(1);
    expect(remade[0]).toMatchObject({ sessionId: id.s2027, feeTypeId: id.admission });
    expect(String(remade[0].totalAmount)).toBe("2000");
    expect(remade[0].dueDate.toISOString().slice(0, 10)).toBe("2027-01-01"); // not before the session starts
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "SESSION_FIX", entityId: String(e1.studentId) } });
    expect(log.after).toMatchObject({ fromSession: "2026", session: "2027", fromRoll: 1, roll: 1, billsRemoved: 2 });
  });

  it("a moved student is no longer in the old session's list", async () => {
    const s = await sessionFixSetup(sdb(), id.s2026, id.six, id.s2027);
    if (!s.ok) throw new Error(s.error);
    expect(s.setup.rows.map((r) => r.enrollmentId).sort()).toEqual([id.w3, id.w4].sort());
  });
});
