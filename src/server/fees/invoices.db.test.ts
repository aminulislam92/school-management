// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { generateInvoices, previewInvoices, runMonthlyInvoices, type InvoiceRequest } from "./invoices";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-03-15";
const monthly = (from: string, to: string, classIds = [id.six]): InvoiceRequest => ({ sessionId: id.session, feeTypeId: id.tuition, classIds, period: { kind: "MONTHLY", from, to } });
const invoices = async () =>
  (await db.invoice.findMany({ where: { schoolId: S }, orderBy: [{ enrollmentId: "asc" }, { feeTypeId: "asc" }, { periodMonth: "asc" }], include: { lines: true } })).map(
    (i) => `${i.enrollmentId === id.e1 ? "e1" : i.enrollmentId === id.e2 ? "e2" : "e3"}:${i.feeTypeId === id.tuition ? "T" : "A"}:${i.periodMonth ?? "-"}:${i.totalAmount.toFixed(2)}:${i.status}`,
  );

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `INV ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance", "fees", "exams", "sms", "portal", "routine", "certificates"] } })).id;
  actor = (await db.user.create({ data: { email: `inv-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `inv-${run}`, nameBn: "ইনভয়েস", nameEn: "Invoice School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `inv-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.seven = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 10 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  const ft = async (nameEn: string) => (await db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn } })).id;
  id.tuition = await ft("Monthly Tuition");
  id.admission = await ft("Admission Fee");
  id.exam = await ft("Exam Fee");
  await db.feeStructure.createMany({
    data: [
      { schoolId: S, sessionId: id.session, classId: id.six, feeTypeId: id.tuition, amount: "500" },
      { schoolId: S, sessionId: id.session, classId: id.six, feeTypeId: id.admission, amount: "2000" },
    ],
  });
  const student = async (code: string, admitted: string) => {
    const s = await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: code, nameEn: code, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date(admitted) } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.six, sectionId: sec, roll: Number(code.slice(-1)) } })).id;
  };
  id.e1 = await student("2026-0001", "2026-01-03");
  id.e2 = await student("2026-0002", "2026-01-04"); // half free
  await db.studentDiscount.create({ data: { schoolId: S, enrollmentId: id.e2, type: "PERCENT", value: "50", reason: "Half free", approvedById: id.admin } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.invoice.deleteMany({ where }); // lines go with them (cascade)
  await db.studentDiscount.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("making invoices", () => {
  it("previews per class without writing anything; classes without an amount are counted", async () => {
    const p = await previewInvoices(sdb(), monthly("2026-03", "2026-03", [id.six, id.seven]), TODAY);
    expect(p.ok && [p.count, p.total, p.already, p.byClass.map((c) => `${c.nameEn}:${c.students}:${c.invoices}:${c.total}`)]).toEqual([2, "750.00", 0, ["Class Six:2:2:750.00", "Class Seven:0:0:0.00"]]);
    expect(await db.invoice.count({ where: { schoolId: S } })).toBe(0);
  });

  it("refuses: future months, a reversed range, exam fees (for now), a one-time fee asked as monthly", async () => {
    expect(await previewInvoices(sdb(), monthly("2026-03", "2026-04"), TODAY)).toEqual({ ok: false, error: "future" });
    expect(await previewInvoices(sdb(), monthly("2026-03", "2026-02"), TODAY)).toEqual({ ok: false, error: "range" });
    expect(await previewInvoices(sdb(), { ...monthly("2026-03", "2026-03"), feeTypeId: id.exam }, TODAY)).toEqual({ ok: false, error: "examLater" });
    expect(await previewInvoices(sdb(), { ...monthly("2026-03", "2026-03"), feeTypeId: id.admission }, TODAY)).toEqual({ ok: false, error: "frequency" });
    expect(await previewInvoices(sdb(), monthly("2026-03", "2026-03", []), TODAY)).toEqual({ ok: false, error: "classes" });
  });

  it("makes the invoices with lines (discount as a negative line), never twice, and logs the batch", async () => {
    expect(await generateInvoices(sdb(), S, monthly("2026-02", "2026-03"), id.admin, TODAY)).toEqual({ ok: true, made: 4, total: "1500.00", already: 0 });
    expect(await invoices()).toEqual(["e1:T:2:500.00:UNPAID", "e1:T:3:500.00:UNPAID", "e2:T:2:250.00:UNPAID", "e2:T:3:250.00:UNPAID"]);
    const half = await db.invoice.findFirstOrThrow({ where: { enrollmentId: id.e2, periodMonth: 3 }, include: { lines: { orderBy: { id: "asc" } } } });
    expect([half.title, half.dueDate.toISOString().slice(0, 10), half.lines.map((l) => `${l.type}:${l.amount.toFixed(2)}`)]).toEqual(["মাসিক বেতন - মার্চ ২০২৬", "2026-03-10", ["FEE:500.00", "DISCOUNT:-250.00"]]);
    // Again (and a wider range): only January is new.
    expect(await generateInvoices(sdb(), S, monthly("2026-01", "2026-03"), id.admin, TODAY)).toEqual({ ok: true, made: 2, total: "750.00", already: 4 });
    expect(await generateInvoices(sdb(), S, monthly("2026-01", "2026-03"), id.admin, TODAY)).toEqual({ ok: true, made: 0, total: "0.00", already: 6 });
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "Invoice" } });
    expect(logs.map((l) => (l.after as { invoices: number }).invoices)).toEqual([4, 2]); // nothing logged when nothing was made
  });

  it("one-time fee: once per student, a full-free student's invoice is already paid", async () => {
    await db.studentDiscount.create({ data: { schoolId: S, enrollmentId: id.e1, feeTypeId: id.admission, type: "PERCENT", value: "100", reason: "Full free", approvedById: id.admin } });
    const req: InvoiceRequest = { sessionId: id.session, feeTypeId: id.admission, classIds: [id.six], period: { kind: "ONE_TIME", dueDate: "2026-03-31" } };
    expect(await generateInvoices(sdb(), S, req, id.admin, TODAY)).toEqual({ ok: true, made: 2, total: "1000.00", already: 0 });
    expect((await invoices()).filter((x) => x.includes(":A:"))).toEqual(["e1:A:-:0.00:PAID", "e2:A:-:1000.00:UNPAID"]); // e2's 50% is for all fees
    expect(await generateInvoices(sdb(), S, req, id.admin, TODAY)).toEqual({ ok: true, made: 0, total: "0.00", already: 2 });
  });

  it("monthly job: fills months since the first billed one, bills a new student from their admission month, and never twice", async () => {
    // A student admitted in mid-February joins.
    const sec = (await db.section.findFirstOrThrow({ where: { schoolId: S } })).id;
    const s = await db.student.create({ data: { schoolId: S, studentCode: "2026-0003", nameBn: "৩", nameEn: "3", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-02-14") } });
    id.e3 = (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.six, sectionId: sec, roll: 3 } })).id;
    // April 1st: the job.
    const report = await runMonthlyInvoices("2026-04-01");
    expect(report.find((r) => r.school === `inv-${run}`)).toEqual({ school: `inv-${run}`, made: 5 }); // April ×2, e3: Feb, Mar, Apr
    expect((await invoices()).filter((x) => x.startsWith("e3"))).toEqual(["e3:T:2:500.00:UNPAID", "e3:T:3:500.00:UNPAID", "e3:T:4:500.00:UNPAID"]);
    expect((await runMonthlyInvoices("2026-04-01")).find((r) => r.school === `inv-${run}`)?.made).toBe(0);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Invoice", userId: null } });
    expect(log.after).toEqual({ period: "2026-01..2026-04", by: "monthly job", invoices: 5 });
  });

  it("a school's first month with the job: only that month, not January onward", async () => {
    // A fresh monthly fee nobody was billed for yet.
    const bus = await db.feeType.create({ data: { schoolId: S, nameBn: "বাস", nameEn: "Bus", frequency: "MONTHLY" } });
    await db.feeStructure.create({ data: { schoolId: S, sessionId: id.session, classId: id.six, feeTypeId: bus.id, amount: "300" } });
    await runMonthlyInvoices("2026-05-01");
    const busMonths = await db.invoice.findMany({ where: { schoolId: S, feeTypeId: bus.id }, select: { periodMonth: true } });
    expect([...new Set(busMonths.map((b) => b.periodMonth))]).toEqual([5]);
    await db.invoice.deleteMany({ where: { feeTypeId: bus.id } });
    await db.feeStructure.deleteMany({ where: { feeTypeId: bus.id } });
    await db.feeType.delete({ where: { id: bus.id } });
  });
});
