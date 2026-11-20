// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { addDiscount, DiscountInput, listDiscounts, parseDiscountForm, setDiscountActive } from "./discounts";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const raw = (over: Record<string, string> = {}) => ({ studentCode: "2026-0001", feeTypeId: "", type: "PERCENT", value: "50", reason: "Half free", ...over });
const input = (over: Record<string, string> = {}) => DiscountInput.parse(raw(over));
const shown = async (show: "active" | "inactive" | "all" = "active", q = "") =>
  (await listDiscounts(sdb(), { show, q })).map((d) => `${d.enrollment.student.studentCode}:${d.feeType?.nameEn ?? "all"}:${d.type}:${d.value}`);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `DS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ছাড়", nameEn: "Discount School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  actor = (await db.user.create({ data: { email: `ds-${run}@x.test` } })).id;
  S = await make(`ds-${run}`);
  other = await make(`ds2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.old = (await db.academicSession.create({ data: { schoolId: S, name: "2025", type: "SCHOOL", startDate: new Date("2025-01-01"), endDate: new Date("2025-12-31") } })).id;
  id.now = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: six, name: "A" } })).id;
  const student = async (code: string, opts: { left?: boolean; sessionId?: number } = {}) => {
    const s = await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: code, nameEn: `S ${code}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05"), status: opts.left ? "LEFT" : "ACTIVE" } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: opts.sessionId ?? id.now, classId: six, sectionId: sec, roll: Number(code.slice(-1)), status: opts.left ? "LEFT" : "ACTIVE" } })).id;
  };
  id.e1 = await student("2026-0001");
  id.e2 = await student("2026-0002");
  await student("2026-0003", { left: true });
  await student("2025-0009", { sessionId: id.old });
  await db.student.create({ data: { schoolId: other, studentCode: "2026-0007", nameBn: "x", nameEn: "x", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } });
  const ft = async (schoolId: number, nameEn: string) => (await db.feeType.findFirstOrThrow({ where: { schoolId, nameEn } })).id;
  id.tuition = await ft(S, "Monthly Tuition");
  id.exam = await ft(S, "Exam Fee");
  id.otherTuition = await ft(other, "Monthly Tuition");
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.studentDiscount.deleteMany({ where });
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

describe("discount form rules", () => {
  it("percent 0–100, taka above 0, a reason, Bangla digits are fine", () => {
    expect(DiscountInput.parse(raw({ value: "১০০" })).value).toBe("100.00");
    expect(DiscountInput.parse(raw({ type: "FIXED", value: "২০০" })).value).toBe("200.00");
    const issue = (over: Record<string, string>) => DiscountInput.safeParse(raw(over)).error?.issues.map((i) => `${String(i.path[0])}:${i.message}`);
    expect(issue({ value: "101" })).toEqual(["value:percent"]);
    expect(issue({ value: "0" })).toEqual(["value:percent"]);
    expect(issue({ type: "FIXED", value: "-5" })).toEqual(["value:amount"]);
    expect(issue({ reason: "ok" })).toEqual(["reason:reason"]);
    expect(issue({ studentCode: "" })).toEqual(["studentCode:studentCode"]);
    expect(issue({ type: "HALF" })).toEqual(["type:type"]);
  });

  it("the form reports every problem at once, also a bad amount next to a bad reason", () => {
    const form = (over: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries(raw(over))) f.set(k, v);
      return parseDiscountForm(f);
    };
    expect(form({ value: "১৫০", reason: "ab" })).toEqual({ success: false, errors: { reason: "reason", value: "percent" } });
    expect(form({ type: "FIXED", value: "০" })).toEqual({ success: false, errors: { value: "amount" } });
    expect(form({}).success).toBe(true);
  });
});

describe("student discounts", () => {
  it("gives a discount to this session's enrollment, records the approver and logs it", async () => {
    const r = await addDiscount(sdb(), S, input(), id.admin);
    expect(r.ok).toBe(true);
    id.d1 = r.ok ? r.id! : 0;
    const d = await db.studentDiscount.findUniqueOrThrow({ where: { id: id.d1 } });
    expect([d.enrollmentId, d.feeTypeId, d.value.toFixed(2), d.approvedById]).toEqual([id.e1, null, "50.00", id.admin]);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "StudentDiscount" } });
    expect(log.after).toEqual({ student: "S 2026-0001 (2026-0001)", fee: "all fees", type: "PERCENT", value: "50.00", reason: "Half free" });
  });

  it("one active discount per student per fee: a second on the same fee is refused, another fee is fine", async () => {
    expect(await addDiscount(sdb(), S, input({ value: "100" }), id.admin)).toEqual({ ok: false, error: "duplicate", field: "feeTypeId" });
    const r = await addDiscount(sdb(), S, input({ feeTypeId: String(id.tuition), type: "FIXED", value: "200", reason: "Sibling" }), id.admin);
    expect(r.ok).toBe(true);
    id.d2 = r.ok ? r.id! : 0;
    expect(await shown()).toEqual(["2026-0001:Monthly Tuition:FIXED:200.00", "2026-0001:all:PERCENT:50.00"]);
  });

  it("refuses unknown, left, not-enrolled and other-school students, and foreign or switched-off fee types", async () => {
    expect(await addDiscount(sdb(), S, input({ studentCode: "9999-0000" }), id.admin)).toEqual({ ok: false, error: "studentNotFound", field: "studentCode" });
    expect(await addDiscount(sdb(), S, input({ studentCode: "2026-0003" }), id.admin)).toEqual({ ok: false, error: "studentLeft", field: "studentCode" });
    expect(await addDiscount(sdb(), S, input({ studentCode: "2025-0009" }), id.admin)).toEqual({ ok: false, error: "notEnrolled", field: "studentCode" });
    expect(await addDiscount(sdb(), S, input({ studentCode: "2026-0007" }), id.admin)).toEqual({ ok: false, error: "studentNotFound", field: "studentCode" }); // other school's
    expect(await addDiscount(sdb(), S, input({ studentCode: "2026-0002", feeTypeId: String(id.otherTuition) }), id.admin)).toEqual({ ok: false, error: "feeTypeId", field: "feeTypeId" });
    await db.feeType.update({ where: { id: id.exam }, data: { isActive: false } });
    expect(await addDiscount(sdb(), S, input({ studentCode: "2026-0002", feeTypeId: String(id.exam) }), id.admin)).toEqual({ ok: false, error: "feeTypeId", field: "feeTypeId" });
    await db.feeType.update({ where: { id: id.exam }, data: { isActive: true } });
  });

  it("switch off and on; turning on again is refused when another is active on the same fee", async () => {
    expect(await setDiscountActive(sdb(), S, id.d1, false, id.admin)).toEqual({ ok: true });
    expect(await shown("inactive")).toEqual(["2026-0001:all:PERCENT:50.00"]);
    // A new "all fees" discount replaces it…
    expect((await addDiscount(sdb(), S, input({ value: "100", reason: "Full free now" }), id.admin)).ok).toBe(true);
    // …so the old one can't come back while the new one is on.
    expect(await setDiscountActive(sdb(), S, id.d1, true, id.admin)).toEqual({ ok: false, error: "duplicate" });
    expect(await setDiscountActive(forSchool(other), other, id.d2, false, id.admin)).toEqual({ ok: false, error: "notFound" });
    expect((await shown("all")).length).toBe(3);
    expect(await shown("all", "0002")).toEqual([]);
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "StudentDiscount", action: "DEACTIVATE" } });
    expect(logs.map((l) => l.entityId)).toEqual([String(id.d1)]);
  });

  it("an earlier session's discount is not listed and can't be switched", async () => {
    const e = await db.enrollment.findFirstOrThrow({ where: { schoolId: S, sessionId: id.old } });
    const old = await db.studentDiscount.create({ data: { schoolId: S, enrollmentId: e.id, type: "PERCENT", value: "10", reason: "old", approvedById: id.admin } });
    expect(await shown("all", "2025-0009")).toEqual([]);
    expect(await setDiscountActive(sdb(), S, old.id, false, id.admin)).toEqual({ ok: false, error: "oldSession" });
  });
});
