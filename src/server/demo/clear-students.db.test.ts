// npm run test:db — emptying a test school of its students (npm run demo:clear): everything that
// hangs on them goes, the school's setup and staff stay, another school is untouched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { readImportFile, runImport } from "@/server/students/import";
import { clearStudents, countStudentData } from "./clear-students";
import { loadDemoSetup } from "./demo-setup";
import { demoCsv, demoImportFiles } from "./import-demo";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};

const fill = async (schoolId: number, perSection: number) => {
  const setup = (await loadDemoSetup(db, schoolId))!;
  const f = demoImportFiles(setup, { perSection, seed: schoolId }).find((x) => !x.path.startsWith("_"))!;
  const file = await readImportFile(f.path, new TextEncoder().encode(demoCsv(f)).buffer as ArrayBuffer);
  if (!file.ok) throw new Error(file.error);
  const session = (await db.academicSession.findFirstOrThrow({ where: { schoolId, isCurrent: true } })).id;
  const r = await runImport(forSchool(schoolId), schoolId, session, file.rows, actor);
  if (!r.ok) throw new Error("import");
  return session;
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Clr ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 500, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `clr-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "মোছা", nameEn: "Clear", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    const six = await db.schoolClass.findFirstOrThrow({ where: { schoolId: r.schoolId, order: 9 } });
    await db.section.create({ data: { schoolId: r.schoolId, classId: six.id, name: "A" } });
    return r.schoolId;
  };
  S = await make(`clr-${run}`);
  other = await make(`clr2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  const session = await fill(S, 8);
  await fill(other, 3);

  // what hangs on S's students: a bill and its payment, attendance, a guardian's login, a counter
  const e = await db.enrollment.findFirstOrThrow({ where: { schoolId: S } });
  const type = await db.feeType.findFirstOrThrow({ where: { schoolId: S } });
  const inv = await db.invoice.create({ data: { schoolId: S, enrollmentId: e.id, sessionId: session, feeTypeId: type.id, title: "বেতন", dueDate: new Date("2026-02-10"), totalAmount: "500", paidAmount: "500", status: "PAID", lines: { create: [{ type: "FEE", description: "বেতন", amount: "500" }] } } });
  const pay = await db.payment.create({ data: { schoolId: S, enrollmentId: e.id, receiptNo: `R-${run}`, amount: "500", method: "CASH", paidAt: new Date(), collectedById: id.admin } });
  await db.paymentAllocation.create({ data: { paymentId: pay.id, invoiceId: inv.id, amount: "500" } });
  await db.schoolCounter.create({ data: { schoolId: S, key: "receipt:2026", value: 1 } });
  await db.attendance.create({ data: { schoolId: S, enrollmentId: e.id, date: new Date("2026-02-01"), status: "PRESENT", takenById: id.admin } });
  const g = await db.guardian.findFirstOrThrow({ where: { schoolId: S } });
  const gu = await db.user.create({ data: { schoolId: S, phone: g.phone, roles: { create: [{ role: "GUARDIAN" }] } } });
  await db.guardian.update({ where: { id: g.id }, data: { userId: gu.id } });
  await db.auditLog.create({ data: { schoolId: S, userId: gu.id, action: "LOGIN", entity: "User", entityId: String(gu.id) } });
}, 120_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await clearStudents(db, schoolId);
    await db.section.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.staff.deleteMany({ where });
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
}, 120_000);

describe("emptying a test school of its students", () => {
  it("counts first, then removes it all; the setup, staff and the other school stay", async () => {
    const before = await countStudentData(db, S);
    expect(before).toMatchObject({ students: 8, enrollments: 8, attendance: 1, invoices: 1, payments: 1, logins: 1 });
    expect(await clearStudents(db, S)).toEqual(before);
    expect(Object.values(await countStudentData(db, S)).every((n) => n === 0)).toBe(true);
    expect(await db.guardian.count({ where: { schoolId: S } })).toBe(0);
    expect(await db.schoolCounter.count({ where: { schoolId: S, OR: [{ key: { startsWith: "student:" } }, { key: { startsWith: "receipt:" } }] } })).toBe(0);
    // the audit log keeps its rows; the setup and the admin stay
    expect(await db.auditLog.count({ where: { schoolId: S, action: "LOGIN", userId: null } })).toBe(1);
    expect(await db.section.count({ where: { schoolId: S } })).toBe(1);
    expect(await db.user.findUnique({ where: { id: id.admin } })).not.toBeNull();
    expect((await countStudentData(db, other)).students).toBe(3);
    // a fresh list admits again from Student ID 0001
    await fill(S, 2);
    expect((await db.student.findMany({ where: { schoolId: S }, orderBy: { id: "asc" } }))[0].studentCode).toMatch(/-0001$/);
  });
});
