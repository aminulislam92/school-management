// npm run test:db — months in advance (paid at the office before they come), and that a month
// to come is never counted as owed.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { collectPanel } from "./collect";
import { voidPayment } from "./corrections";
import { advanceMonths } from "./invoices";
import { collectPayment, openInvoices, type CollectInput } from "./payments";
import { receiptData } from "./receipts";
import { duesReport } from "./reports";
import { studentDues, studentFees } from "./student-fees";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-10-20";
const MONTH = "2026-10";
const pay = (over: Partial<CollectInput> = {}) =>
  collectPayment(sdb(), S, { enrollmentId: id.e1, invoiceIds: [id.sep, id.oct], amount: "1650", method: "CASH", trxId: "", paidOn: TODAY, ...over }, id.admin, TODAY);

async function invoice(enrollmentId: number, month: number, fee: string, late?: string) {
  const total = (Number(fee) + Number(late ?? 0)).toFixed(2);
  return (
    await db.invoice.create({
      data: {
        schoolId: S, enrollmentId, sessionId: id.session, feeTypeId: id.tuition, periodYear: 2026, periodMonth: month, title: `মাসিক বেতন ${month}`,
        dueDate: new Date(`2026-${String(month).padStart(2, "0")}-10`), totalAmount: total,
        lines: { create: [{ type: "FEE", description: `মাসিক বেতন ${month}`, amount: fee }, ...(late ? [{ type: "LATE_FEE" as const, description: "late", amount: late }] : [])] },
      },
    })
  ).id;
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `ADV ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `adv-${run}@x.test` } })).id;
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
  S = await make(`adv-${run}`);
  other = await make(`adv2-${run}`);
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
  await db.feeStructure.create({ data: { schoolId: S, sessionId: id.session, classId: six, feeTypeId: id.tuition, amount: "800.00" } });
  id.sep = await invoice(id.e1, 9, "800.00", "50.00");
  id.oct = await invoice(id.e1, 10, "800.00");
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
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
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("months in advance", () => {
  it("offers the months after this one up to the session's end, at the class's amount", async () => {
    const offer = await advanceMonths(sdb(), id.e1, MONTH);
    expect(offer.map((f) => [f.nameEn, f.months.map((m) => [m.key.split(":")[1], m.invoice.total])])).toEqual([["Monthly Tuition", [["2026-11", "800.00"], ["2026-12", "800.00"]]]]);
    expect(await advanceMonths(sdb(), id.e1, "2026-12")).toEqual([]); // the session's last month: nothing to come
    expect(await advanceMonths(forSchool(other), id.e1, MONTH)).toEqual([]);
  });

  it("only in full: Sep + Oct + Nov + Dec = 3250; a made-up month is refused", async () => {
    const offer = await advanceMonths(sdb(), id.e1, MONTH);
    const keys = offer[0].months.map((m) => m.key);
    expect(await pay({ advance: keys, amount: "3000" })).toEqual({ ok: false, error: "advanceFull", due: "3250.00" });
    expect(await pay({ advance: [`${id.tuition}:2027-01`], amount: "2450" })).toEqual({ ok: false, error: "changed" });
    expect(await pay({ advance: keys, amount: "3250", invoiceIds: [] })).toMatchObject({ ok: false, error: "advanceFull", due: "1600.00" });
    expect(await db.invoice.count({ where: { schoolId: S, periodMonth: { gt: 10 } } })).toBe(0); // nothing billed by a refusal

    const r = await pay({ advance: keys, amount: "3250" });
    if (!r.ok) throw new Error(r.error);
    id.p1 = r.paymentId;
    const months = await db.invoice.findMany({ where: { schoolId: S, enrollmentId: id.e1 }, orderBy: { periodMonth: "asc" }, select: { periodMonth: true, status: true, paidAmount: true } });
    expect(months.map((m) => `${m.periodMonth}:${m.status}:${m.paidAmount.toFixed(2)}`)).toEqual(["9:PAID:850.00", "10:PAID:800.00", "11:PAID:800.00", "12:PAID:800.00"]);
    expect(await advanceMonths(sdb(), id.e1, MONTH)).toEqual([]); // billed now
    // the receipt: Sep–Dec together, nothing left
    const st = (await receiptData(sdb(), r.paymentId, { withDue: true }))?.statement;
    expect(st?.items.map((i) => (i.kind === "monthly" ? [i.type, i.from.month, i.to.month, i.count, i.each, i.amount] : i))).toEqual([
      ["FEE", 9, 12, 4, "800.00", "3200.00"],
      ["LATE_FEE", 9, 9, 1, null, "50.00"],
    ]);
    expect([st?.total, st?.paidNow, st?.remaining]).toEqual(["3250.00", "3250.00", "0.00"]);
  });

  it("a month to come is never owed: voiding the advance receipt leaves Nov/Dec unpaid but not due", async () => {
    const v = await voidPayment(sdb(), S, id.p1, "ভুল", id.admin);
    expect(v.ok).toBe(true);
    const open = await openInvoices(sdb(), id.e1, MONTH);
    expect(open.map((i) => [i.title, i.upcoming])).toEqual([["মাসিক বেতন 9", false], ["মাসিক বেতন 10", false], ["মাসিক বেতন - নভেম্বর ২০২৬", true], ["মাসিক বেতন - ডিসেম্বর ২০২৬", true]]);
    expect((await collectPanel(sdb(), id.e1, MONTH))?.due).toBe("1650.00");
    expect((await studentDues(sdb(), (await db.enrollment.findUniqueOrThrow({ where: { id: id.e1 } })).studentId, MONTH)).due).toBe("1650.00");
    expect((await studentFees(sdb(), (await db.enrollment.findUniqueOrThrow({ where: { id: id.e1 } })).studentId, MONTH)).due).toBe("1650.00");
    const report = await duesReport(sdb(), { sessionIds: [id.session] }, MONTH);
    expect(JSON.stringify(report)).not.toContain("নভেম্বর");
    // in December, December is owed
    expect((await collectPanel(sdb(), id.e1, "2026-12"))?.due).toBe("3250.00");
    // and can still be paid now, like any open invoice
    const r = await pay({ invoiceIds: [id.sep, id.oct, open[2].id], amount: "2450" });
    expect(r.ok).toBe(true);
  });
});
