// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toDhakaYmd } from "@/lib/dates";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { collectPayment } from "./payments";
import { listReceipts, receiptData } from "./receipts";
import { paymentIdFromCode, receiptCode, verifyReceipt } from "./receipt-verify";
import { receiptFor } from "@/server/scanner/scanner";
import { receiptBarcodeText } from "@/server/scanner/scan-rules";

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
  planId = (await db.plan.create({ data: { name: `RCT ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `rct-${run}@x.test` } })).id;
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
  S = await make(`rct-${run}`);
  other = await make(`rct2-${run}`);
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

const take = (enrollmentId: number, invoiceIds: number[], amount: string, paidOn = TODAY, method = "CASH", trxId = "") =>
  collectPayment(sdb(), S, { enrollmentId, invoiceIds, amount, method, trxId, paidOn }, id.admin, TODAY);

describe("receipts", () => {
  it("a receipt shows what this payment paid, month by month, and who took it", async () => {
    const r = await take(id.e1, [id.jan, id.feb, id.mar], "600", TODAY, "BKASH", "TRX1");
    if (!r.ok) throw new Error(r.error);
    id.p1 = r.paymentId;
    const d = await receiptData(sdb(), r.paymentId);
    expect([d?.payment.receiptNo, d?.payment.amount, d?.payment.method, d?.payment.trxId, d?.payment.status]).toEqual(["R-2026-00001", "600.00", "BKASH", "TRX1", "VALID"]);
    expect(d?.lines.map((l) => [l.title, l.amount])).toEqual([["মাসিক বেতন 1", "550.00"], ["মাসিক বেতন 2", "50.00"]]);
    expect([d?.student.studentCode, d?.student.section, d?.student.roll, d?.payment.collectedBy.nameEn, d?.school.nameEn, d?.school.logo]).toEqual(["2026-0001", "A", 1, "Admin", "Pay School", null]);
    expect(await receiptData(forSchool(other), r.paymentId)).toBeNull();
    expect(await receiptData(sdb(), 999_999_999)).toBeNull();
    // the PDF's statement: all fees owed step by step — Jan 500 + 50 late, Feb 500 + 20 late, Mar 500;
    // 600 paid now, 970 left in all
    const withDue = await receiptData(sdb(), r.paymentId, { withDue: true });
    // monthly fees come together: tuition Jan–Mar 3 × 500, late fee Jan–Feb 50 + 20
    expect(withDue?.statement?.items.map((i) => (i.kind === "monthly" ? [i.type, i.feeType.nameEn, i.from.month, i.to.month, i.count, i.each, i.amount] : i))).toEqual([
      ["FEE", "Monthly Tuition", 1, 3, 3, "500.00", "1500.00"],
      ["LATE_FEE", "Monthly Tuition", 1, 2, 2, null, "70.00"],
    ]);
    expect(withDue?.statement && { ...withDue.statement, items: undefined }).toEqual({ items: undefined, total: "1570.00", paidBefore: "0.00", paidNow: "600.00", remaining: "970.00" });
    // a month billed after the receipt doesn't change it when printed again
    await new Promise((ok) => setTimeout(ok, 20));
    const apr = await invoice(id.e1, 4, "500.00");
    expect((await receiptData(sdb(), r.paymentId, { withDue: true }))?.statement?.remaining).toBe("970.00");
    await db.invoice.delete({ where: { id: apr } });
    expect(d?.statement).toBeNull();
    expect(d?.payment.collectedBy.role).toBe("ADMIN");
  });

  it("the public check (/r/…): the signed code finds the receipt; a changed, guessed or other school's code doesn't", async () => {
    const code = receiptCode(S, id.p1);
    expect(paymentIdFromCode(S, code)).toBe(id.p1);
    const v = await verifyReceipt(sdb(), S, code);
    expect([v?.receiptNo, v?.amount, v?.status, v?.student.nameEn, v?.student.roll]).toEqual(["R-2026-00001", "600.00", "VALID", "S2026-0001", 1]);
    expect(JSON.stringify(v)).not.toContain("guardian");
    const sig = code.slice(code.indexOf("-") + 1);
    expect(await verifyReceipt(sdb(), S, `${id.p1 + 1}-${sig}`)).toBeNull(); // counting to the next id
    expect(await verifyReceipt(sdb(), S, `${id.p1}-${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`)).toBeNull();
    expect(await verifyReceipt(forSchool(other), other, code)).toBeNull(); // another school's site
    expect(await verifyReceipt(sdb(), S, "garbage")).toBeNull();
  });

  it("scanning a receipt: its barcode (9 + year + number) or its QR finds it — in this school only", async () => {
    const want = { id: id.p1, receiptNo: "R-2026-00001", name: "2026-0001" };
    expect(await receiptFor(sdb(), S, receiptBarcodeText("R-2026-00001"))).toEqual(want);
    expect(await receiptFor(sdb(), S, `http://x.test/r/${receiptCode(S, id.p1)}`)).toEqual(want);
    expect(await receiptFor(forSchool(other), other, receiptBarcodeText("R-2026-00001"))).toBeNull();
    expect(await receiptFor(forSchool(other), other, `http://x.test/r/${receiptCode(S, id.p1)}`)).toBeNull();
    expect(await receiptFor(sdb(), S, "2026-0001")).toBeNull(); // a student card isn't a receipt
    // a hand scanner typing into the receipt list's search box
    expect((await listReceipts(sdb(), { day: "2026-01-01", q: "9202600001" })).rows.map((x) => x.id)).toEqual([id.p1]);
  });

  it("the list: one Dhaka day by default; a receipt number or Student ID finds any day; void ones don't count", async () => {
    const r2 = await take(id.e2, [id.e2jan], "200", "2026-03-19");
    const r3 = await take(id.e1, [id.feb], "100");
    if (!r2.ok || !r3.ok) throw new Error("setup");
    // a later receipt on Feb counts what the first one paid on it
    const st = (await receiptData(sdb(), r3.paymentId, { withDue: true }))?.statement;
    // Jan was paid off by the first one (left out); Feb 520 with 50 paid before, Mar 500
    expect([st?.items.length, st?.total, st?.paidBefore, st?.paidNow, st?.remaining]).toEqual([2, "1020.00", "50.00", "100.00", "870.00"]); // tuition Feb–Mar, late fee Feb
    await db.payment.update({ where: { id: r3.paymentId }, data: { status: "VOID", voidReason: "test" } });
    // A receipt taken "today" keeps the real moment it was taken.
    const today = await listReceipts(sdb(), { day: toDhakaYmd(new Date()), q: "" });
    expect([today.rows.map((x) => x.receiptNo), today.count, today.total]).toEqual([["R-2026-00003", "R-2026-00001"], 1, "600.00"]);
    const yesterday = await listReceipts(sdb(), { day: "2026-03-19", q: "" });
    expect(yesterday.rows.map((x) => [x.receiptNo, x.enrollment.student.studentCode])).toEqual([["R-2026-00002", "2026-0002"]]);
    expect((await listReceipts(sdb(), { day: "2026-01-01", q: "r-2026-00002" })).rows.map((x) => x.id)).toEqual([r2.paymentId]);
    expect((await listReceipts(sdb(), { day: "2026-01-01", q: "২" })).rows.map((x) => x.id)).toEqual([r2.paymentId]);
    expect((await listReceipts(sdb(), { day: "2026-01-01", q: "2026-1" })).rows.map((x) => x.receiptNo)).toEqual(["R-2026-00003", "R-2026-00001"]);
    expect((await listReceipts(forSchool(other), { day: toDhakaYmd(new Date()), q: "" })).rows).toEqual([]);
  });
});
