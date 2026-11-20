// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { collectPayment } from "@/server/fees/payments";
import { addExpense, incomeExpense, monthExpenses, voidExpense } from "./expenses";
import { parseExpenseForm } from "./expense-schema";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-03-20";

async function invoice(enrollmentId: number, month: number, fee: string, late?: string) {
  const total = (Number(fee) + Number(late ?? 0)).toFixed(2);
  return (
    await db.invoice.create({
      data: {
        schoolId: S, enrollmentId, sessionId: id.session, feeTypeId: id.tuition, periodYear: 2026, periodMonth: month, title: `মাসিক বেতন ${month}`,
        dueDate: new Date(`2026-${String(month).padStart(2, "0")}-10`), totalAmount: total,
        lines: { create: [{ type: "FEE", description: "fee", amount: fee }, ...(late ? [{ type: "LATE_FEE" as const, description: "late", amount: late }] : [])] },
      },
    })
  ).id;
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `EXP ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `exp-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "পেমেন্ট", nameEn: "Pay School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`exp-${run}`);
  other = await make(`exp2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: six, name: "A" } })).id;
  id.tuition = (await db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn: "Monthly Tuition" } })).id;
  const student = async (code: string) => {
    const s = await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: code, nameEn: `S${code}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: six, sectionId: sec, roll: Number(code.slice(-1)) } })).id;
  };
  id.e1 = await student("2026-0001");
  id.e2 = await student("2026-0002");
  id.jan = await invoice(id.e1, 1, "500.00", "50.00");
  id.feb = await invoice(id.e1, 2, "500.00", "20.00");
  id.mar = await invoice(id.e1, 3, "500.00");
  id.e2jan = await invoice(id.e2, 1, "500.00");
}, 60_000);

afterAll(async () => {
  await db.expense.deleteMany({ where: { schoolId: { in: [S, other] } } }); // one was made by S's admin in the other school
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.paymentAllocation.deleteMany({ where: { payment: where } });
    await db.payment.deleteMany({ where });
    await db.invoice.deleteMany({ where });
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
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

const add = (date: string, category: string, amount: string, s = S) => {
  const r = parseExpenseForm({ date, category, description: "", amount, method: "CASH", voucherNo: "" }, TODAY);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return addExpense(forSchool(s), s, r.data, id.admin);
};

describe("expenses and income / expense", () => {
  it("a month's expenses: newest first, by category; a void one stays listed but isn't counted", async () => {
    const a = await add("2026-03-05", "বিদ্যুৎ বিল", "2500");
    await add("2026-03-10", "স্টেশনারি", "300.50");
    await add("2026-03-12", "বিদ্যুৎ বিল", "100");
    const wrong = await add("2026-03-15", "স্টেশনারি", "9999");
    await add("2026-02-28", "ভাড়া", "5000");
    await add("2026-03-01", "অন্য স্কুল", "1", other);
    expect(await voidExpense(sdb(), S, wrong, "ab", id.admin)).toEqual({ ok: false, error: "reason" });
    expect(await voidExpense(forSchool(other), other, wrong, "typed twice", id.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await voidExpense(sdb(), S, wrong, "ভুল অঙ্ক", id.admin)).toEqual({ ok: true });
    expect(await voidExpense(sdb(), S, wrong, "ভুল অঙ্ক", id.admin)).toEqual({ ok: false, error: "alreadyVoid" });

    const m = await monthExpenses(sdb(), "2026-03");
    expect(m.rows.map((r) => [r.date, r.category, r.amount, r.status])).toEqual([
      ["2026-03-15", "স্টেশনারি", "9999.00", "VOID"],
      ["2026-03-12", "বিদ্যুৎ বিল", "100.00", "VALID"],
      ["2026-03-10", "স্টেশনারি", "300.50", "VALID"],
      ["2026-03-05", "বিদ্যুৎ বিল", "2500.00", "VALID"],
    ]);
    expect([m.total, m.count, m.byCategory]).toEqual(["2900.50", 3, [{ category: "বিদ্যুৎ বিল", total: "2600.00" }, { category: "স্টেশনারি", total: "300.50" }]]);
    expect(m.usedCategories).toEqual(["বিদ্যুৎ বিল", "ভাড়া", "স্টেশনারি"]); // most used first, then A–Z
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "Expense" }, orderBy: { id: "asc" } });
    expect([logs.length, logs.at(-1)?.action, logs[0].entityId]).toEqual([6, "VOID", String(a)]);
  });

  it("income (fees taken) against expense, month by month", async () => {
    const r = await collectPayment(sdb(), S, { enrollmentId: id.e1, invoiceIds: [id.jan], amount: "550", method: "CASH", trxId: "", paidOn: "2026-03-18" }, id.admin, TODAY);
    if (!r.ok) throw new Error(r.error);
    const y = await incomeExpense(sdb(), "2026-03", 3);
    expect(y.months).toEqual([
      { ym: "2026-01", income: "0.00", expense: "0.00", balance: "0.00" },
      { ym: "2026-02", income: "0.00", expense: "5000.00", balance: "-5000.00" },
      { ym: "2026-03", income: "550.00", expense: "2900.50", balance: "-2350.50" },
    ]);
    expect([y.income, y.expense, y.balance]).toEqual(["550.00", "7900.50", "-7350.50"]);
  });
});
