// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { generateInvoices } from "./invoices";
import { listLateFeeRules, parseLateFeeForm, saveLateFeeRule } from "./late-fee-rules";
import { applyLateFees, invoiceParts, runLateFees } from "./late-fees-job";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ isActive: "on", dueDay: "10", type: "PER_DAY", amount: "10", maxAmount: "", ...o })) f.set(k, v);
  return parseLateFeeForm(f);
};
const rule = (o: Record<string, string> = {}) => {
  const r = form(o);
  if (!r.success) throw new Error(JSON.stringify(r.errors));
  return r.data;
};
/** An invoice with a fee line (and an optional discount line), due on `due`. */
async function invoice(month: number, fee: string, due: string, extra: { discount?: string; paid?: string; status?: "UNPAID" | "PARTIAL" | "PAID" } = {}) {
  const total = (Number(fee) - Number(extra.discount ?? 0)).toFixed(2);
  return (
    await db.invoice.create({
      data: {
        schoolId: S, enrollmentId: id.e1, sessionId: id.session, feeTypeId: id.tuition, periodYear: 2026, periodMonth: month, title: `m${month}`,
        dueDate: new Date(due), totalAmount: total, paidAmount: extra.paid ?? "0", status: extra.status ?? "UNPAID",
        lines: { create: [{ type: "FEE", description: "fee", amount: fee }, ...(extra.discount ? [{ type: "DISCOUNT" as const, description: "d", amount: `-${extra.discount}` }] : [])] },
      },
    })
  ).id;
}
const late = async (invoiceId: number) => {
  const i = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { lines: { where: { type: "LATE_FEE" } } } });
  return `${i.totalAmount.toFixed(2)}|${i.lines.map((l) => `${l.amount.toFixed(2)} ${l.description}`).join(",")}`;
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `LF ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance", "fees", "exams", "sms", "portal", "routine", "certificates"] } })).id;
  actor = (await db.user.create({ data: { email: `lf-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "জরিমানা", nameEn: "Late School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`lf-${run}`);
  other = await make(`lf2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  id.tuition = (await db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn: "Monthly Tuition" } })).id;
  id.otherTuition = (await db.feeType.findFirstOrThrow({ where: { schoolId: other, nameEn: "Monthly Tuition" } })).id;
  await db.feeStructure.create({ data: { schoolId: S, sessionId: id.session, classId: id.six, feeTypeId: id.tuition, amount: "500" } });
  const s = await db.student.create({ data: { schoolId: S, studentCode: "2026-0001", nameBn: "র", nameEn: "R", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
  id.e1 = (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.six, sectionId: sec, roll: 1 } })).id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.invoice.deleteMany({ where });
    await db.lateFeeRule.deleteMany({ where });
    await db.feeStructure.deleteMany({ where });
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

describe("late-fee rule form", () => {
  it("checks every field at once; a one-off rule keeps no cap", () => {
    expect(form({ dueDay: "31", amount: "0", maxAmount: "-1", type: "X" })).toEqual({ success: false, errors: { dueDay: "dueDay", type: "type", amount: "amount", maxAmount: "maxAmount" } });
    expect(form({ amount: "50", maxAmount: "20" })).toEqual({ success: false, errors: { maxAmount: "maxBelowAmount" } });
    expect(rule({ dueDay: "১৫", amount: "১০", maxAmount: "২০০" })).toEqual({ isActive: true, dueDay: 15, type: "PER_DAY", amount: "10.00", maxAmount: "200.00" });
    expect(rule({ type: "FIXED_ONCE", amount: "100", maxAmount: "20" }).maxAmount).toBeNull();
    expect(rule({ isActive: "" }).isActive).toBe(false);
  });
});

describe("late-fee rules", () => {
  it("one rule per fee type: create, unchanged, update — all logged; another school's fee type is refused", async () => {
    expect(await saveLateFeeRule(sdb(), S, id.tuition, rule({ amount: "10", maxAmount: "200", dueDay: "15" }), id.admin)).toEqual({ ok: true, changed: true });
    expect(await saveLateFeeRule(sdb(), S, id.tuition, rule({ amount: "10", maxAmount: "200", dueDay: "15" }), id.admin)).toEqual({ ok: true, changed: false });
    expect((await listLateFeeRules(sdb())).find((r) => r.id === id.tuition)?.rule).toEqual({ dueDay: 15, type: "PER_DAY", amount: "10.00", maxAmount: "200.00", isActive: true });
    expect(await saveLateFeeRule(sdb(), S, id.otherTuition, rule(), id.admin)).toEqual({ ok: false, error: "feeTypeId" });
    expect(await db.lateFeeRule.count({ where: { schoolId: S } })).toBe(1);
    expect((await db.auditLog.findMany({ where: { schoolId: S, entity: "LateFeeRule" } })).map((l) => l.action)).toEqual(["CREATE"]);
  });

  it("monthly invoices take the rule's due day", async () => {
    expect((await generateInvoices(sdb(), S, { sessionId: id.session, feeTypeId: id.tuition, classIds: [id.six], period: { kind: "MONTHLY", from: "2026-11", to: "2026-11" } }, id.admin, "2026-11-03")).ok).toBe(true);
    const inv = await db.invoice.findFirstOrThrow({ where: { schoolId: S, periodMonth: 11 } });
    expect(inv.dueDate.toISOString().slice(0, 10)).toBe("2026-11-15");
    await db.invoice.delete({ where: { id: inv.id } });
  });
});

describe("the daily job", () => {
  it("splits an invoice: payments go to late fee first; a waiver marks it", () => {
    const L = (type: string, amount: string) => ({ type, amount: { toFixed: () => Number(amount).toFixed(2) } });
    expect(invoiceParts([L("FEE", "500"), L("DISCOUNT", "-100"), L("LATE_FEE", "30")], "50")).toEqual({ feeUnpaid: "380.00", lateCharged: "30.00", waived: false });
    expect(invoiceParts([L("FEE", "500"), L("LATE_FEE", "30"), L("LATE_FEE_WAIVER", "-30")], "0")).toEqual({ feeUnpaid: "500.00", lateCharged: "30.00", waived: true });
    expect(invoiceParts([L("FEE", "500"), L("LATE_FEE", "30")], "530")).toEqual({ feeUnpaid: "0.00", lateCharged: "30.00", waived: false });
  });

  it("adds one late-fee line and raises it day by day, up to the cap; twice a day changes nothing", async () => {
    id.jan = await invoice(1, "500.00", "2026-01-10", { discount: "100.00" });
    expect(await applyLateFees(sdb(), S, "2026-01-10")).toEqual({ changed: 0, added: "0.00" }); // due today: not late yet
    expect(await applyLateFees(sdb(), S, "2026-01-13")).toEqual({ changed: 1, added: "30.00" });
    expect(await late(id.jan)).toBe("430.00|30.00 বিলম্ব জরিমানা (৩ দিন)");
    expect(await applyLateFees(sdb(), S, "2026-01-13")).toEqual({ changed: 0, added: "0.00" });
    // Missed days (the job didn't run): it catches up to the right total, still one line.
    expect(await applyLateFees(sdb(), S, "2026-01-20")).toEqual({ changed: 1, added: "70.00" });
    expect(await late(id.jan)).toBe("500.00|100.00 বিলম্ব জরিমানা (১০ দিন)");
    await applyLateFees(sdb(), S, "2026-03-01");
    expect(await late(id.jan)).toBe("600.00|200.00 বিলম্ব জরিমানা (৫০ দিন)"); // cap 200
  });

  it("stops when the fee is paid off, when waived, for paid invoices, and with the rule off", async () => {
    const paidOff = await invoice(2, "500.00", "2026-02-10", { paid: "500.00", status: "PARTIAL" }); // partial only because no late fee yet: fee itself paid
    const paid = await invoice(3, "500.00", "2026-03-10", { paid: "500.00", status: "PAID" });
    const waived = await invoice(4, "500.00", "2026-04-10");
    await db.invoiceLine.createMany({ data: [{ invoiceId: waived, type: "LATE_FEE", description: "x", amount: "20" }, { invoiceId: waived, type: "LATE_FEE_WAIVER", description: "w", amount: "-20", reason: "poor" }] });
    await applyLateFees(sdb(), S, "2026-05-01");
    expect([await late(paidOff), await late(paid), await late(waived)]).toEqual(["500.00|", "500.00|", "500.00|20.00 x"]);
    // Rule switched off: nothing grows.
    await saveLateFeeRule(sdb(), S, id.tuition, rule({ amount: "10", maxAmount: "200", dueDay: "15", isActive: "" }), id.admin);
    const may = await invoice(5, "500.00", "2026-05-10");
    expect(await applyLateFees(sdb(), S, "2026-06-01")).toEqual({ changed: 0, added: "0.00" });
    expect(await late(may)).toBe("500.00|");
  });

  it("runs for every active school; logs only when something changed", async () => {
    await saveLateFeeRule(sdb(), S, id.tuition, rule({ type: "FIXED_ONCE", amount: "50", dueDay: "15" }), id.admin);
    const report = await runLateFees("2026-06-01");
    expect(report.find((r) => r.school === `lf-${run}`)).toEqual({ school: `lf-${run}`, changed: 1, added: "50.00" }); // May's invoice; Jan is already above 50
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "Invoice", action: "LATE_FEE" }, orderBy: { id: "asc" } });
    expect(logs.map((l) => (l.after as { invoices: number }).invoices)).toEqual([1, 1, 1, 1]); // 13 Jan, 20 Jan, 1 Mar, 1 Jun
  });
});
