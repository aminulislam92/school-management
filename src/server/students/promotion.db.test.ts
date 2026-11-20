// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { promotionSetup, runPromotion, type PromotionRowInput } from "./promotion";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const now = new Date();

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `PRO ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `pro-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "প্রমোশন", nameEn: "Promotion School", eiin: "", board: "", levels: ["SECONDARY", "HIGHER_SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`pro-${run}`);
  other = await make(`pro2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  const session = async (name: string, type: "SCHOOL" | "COLLEGE", start: string, end: string, isCurrent = false) =>
    (await db.academicSession.create({ data: { schoolId: S, name, type, isCurrent, startDate: new Date(start), endDate: new Date(end) } })).id;
  id.s2026 = await session("2026", "SCHOOL", "2026-01-01", "2026-12-31", true);
  id.s2027 = await session("2027", "SCHOOL", "2027-01-01", "2027-12-31");
  id.c2026 = await session("2026-27", "COLLEGE", "2026-07-01", "2027-06-30", true);
  const cls = async (order: number) => (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order } })).id;
  id.six = await cls(9); id.seven = await cls(10); id.ten = await cls(13); id.eleven = await cls(14);
  id.science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" } })).id;
  const section = async (classId: number, name: string, capacity: number | null = null, groupId: number | null = null) => (await db.section.create({ data: { schoolId: S, classId, name, capacity, groupId } })).id;
  id.sixA = await section(id.six, "A"); id.sixB = await section(id.six, "B");
  id.sevenA = await section(id.seven, "A"); id.sevenB = await section(id.seven, "B", 2);
  id.tenA = await section(id.ten, "A"); id.elevenSci = await section(id.eleven, "Science", null, id.science);
  let n = 0;
  const student = async (sessionId: number, classId: number, sectionId: number, roll: number, groupId: number | null = null) => {
    n++;
    const u = await db.user.create({ data: { schoolId: S, email: `st${n}-${run}@x.test` } });
    const st = await db.student.create({ data: { schoolId: S, userId: u.id, studentCode: `2026-${String(n).padStart(4, "0")}`, nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2012-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId, classId, sectionId, roll, groupId } })).id;
  };
  // class six: A 1, A 2, B 1 — and a published final result: B1 first, A2 second, A1 failed
  id.a1 = await student(id.s2026, id.six, id.sixA, 1);
  id.a2 = await student(id.s2026, id.six, id.sixA, 2);
  id.b1 = await student(id.s2026, id.six, id.sixB, 1);
  const batch = await db.resultBatch.create({ data: { schoolId: S, sessionId: id.s2026, classId: id.six, kind: "FINAL", status: "PUBLISHED", processedAt: now, publishedAt: new Date(Date.now() - 60_000) } });
  const result = (enrollmentId: number, passed: boolean, merit: number) =>
    db.result.create({ data: { schoolId: S, batchId: batch.id, enrollmentId, totalMarks: "300", gpa: passed ? "4.5" : "0", letterGrade: passed ? "A" : "F", isPassed: passed, failedSubjects: passed ? 0 : 1, meritPosition: merit, details: { graded: true, subjects: [] } } });
  await result(id.b1, true, 1); await result(id.a2, true, 2); await result(id.a1, false, 3);
  // class ten (no result): two students
  id.t1 = await student(id.s2026, id.ten, id.tenA, 1, id.science);
  id.t2 = await student(id.s2026, id.ten, id.tenA, 2, id.science);
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.enrollmentSubject.deleteMany({ where });
    await db.resultAdjustment.deleteMany({ where });
    await db.classTeacherAssignment.deleteMany({ where: { section: where } });
    await db.mark.deleteMany({ where });
    await db.result.deleteMany({ where });
    await db.resultBatch.deleteMany({ where });
    await db.resultConfigWeight.deleteMany({ where: { resultConfig: where } });
    await db.resultConfig.deleteMany({ where });
    await db.examSubject.deleteMany({ where: { exam: where } });
    await db.examClass.deleteMany({ where: { exam: where } });
    await db.exam.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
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


const rows = (setup: NonNullable<Awaited<ReturnType<typeof promotionSetup>>>): PromotionRowInput[] =>
  setup.rows.map((r) => ({ enrollmentId: r.enrollmentId, action: r.action, sectionId: r.sectionId, groupId: r.groupId, roll: r.roll }));

describe("promotion", () => {
  it("preview: failed stay, passed go up with rolls by merit (per section or whole class)", async () => {
    const p = (await promotionSetup(sdb(), id.s2026, id.six, "section", now))!;
    expect([p.step, p.next?.id, p.promoteTo?.id, p.detainTo?.id, p.result]).toEqual(["next", id.seven, id.s2027, id.s2027, "published"]);
    const by = (e: number) => p.rows.find((r) => r.enrollmentId === e)!;
    expect([by(id.b1), by(id.a2), by(id.a1)].map((r) => [r.action, r.sectionId, r.roll])).toEqual([["PROMOTE", id.sevenB, 1], ["PROMOTE", id.sevenA, 1], ["DETAIN", id.sixA, 1]]);
    const c = (await promotionSetup(sdb(), id.s2026, id.six, "class", now))!;
    expect(c.rows.find((r) => r.enrollmentId === id.a2)!.roll).toBe(2);
    expect(await promotionSetup(forSchool(other), id.s2026, id.six, "section", now)).toBeNull();
    expect(await promotionSetup(sdb(), id.c2026, id.six, "section", now)).toBeNull(); // class six isn't a college class
  });

  it("refuses a broken plan, changing nothing", async () => {
    const p = (await promotionSetup(sdb(), id.s2026, id.six, "section", now))!;
    const plan = rows(p).map((r) => (r.enrollmentId === id.a2 ? { ...r, sectionId: id.sevenB } : r)); // same roll 1 as b1 in 7-B
    const r = await runPromotion(sdb(), S, id.s2026, id.six, plan, id.admin, now);
    expect(r).toEqual({ ok: false, error: "rows", rows: { [id.b1]: "rollTwice", [id.a2]: "rollTwice" } });
    const graduate = await runPromotion(sdb(), S, id.s2026, id.six, [{ enrollmentId: id.a1, action: "GRADUATE", sectionId: null, groupId: null, roll: null }], id.admin, now);
    expect(graduate).toMatchObject({ ok: false, rows: { [id.a1]: "action" } }); // class six has a next class
    expect(await runPromotion(forSchool(other), other, id.s2026, id.six, rows(p), id.admin, now)).toEqual({ ok: false, error: "class" });
    expect(await db.enrollment.count({ where: { schoolId: S, sessionId: id.s2027 } })).toBe(0);
  });

  it("runs: new enrollments next session, old ones marked, results untouched, audited; can't run twice", async () => {
    const p = (await promotionSetup(sdb(), id.s2026, id.six, "section", now))!;
    expect(await runPromotion(sdb(), S, id.s2026, id.six, rows(p), id.admin, now)).toEqual({ ok: true, promoted: 2, detained: 1, graduated: 0 });
    const next = await db.enrollment.findMany({ where: { schoolId: S, sessionId: id.s2027 }, orderBy: { id: "asc" }, select: { classId: true, sectionId: true, roll: true, status: true } });
    expect(next.map((e) => [e.classId, e.sectionId, e.roll, e.status]).sort()).toEqual([[id.seven, id.sevenB, 1, "ACTIVE"], [id.seven, id.sevenA, 1, "ACTIVE"], [id.six, id.sixA, 1, "ACTIVE"]].sort());
    const old = await db.enrollment.findMany({ where: { id: { in: [id.a1, id.a2, id.b1] } }, select: { id: true, status: true } });
    expect(Object.fromEntries(old.map((e) => [e.id, e.status]))).toEqual({ [id.a1]: "DETAINED", [id.a2]: "PROMOTED", [id.b1]: "PROMOTED" });
    expect(await db.result.count({ where: { schoolId: S } })).toBe(3);
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "Promotion" } })).toBe(1);
    const again = (await promotionSetup(sdb(), id.s2026, id.six, "section", now))!;
    expect([again.rows.length, again.done]).toEqual([0, 3]);
    expect(await runPromotion(sdb(), S, id.s2026, id.six, rows(p), id.admin, now)).toMatchObject({ ok: false, error: "rows" });
  });

  it("class ten: graduate by default (login closed), or go on to eleven in the college session", async () => {
    const p = (await promotionSetup(sdb(), id.s2026, id.ten, "section", now))!;
    expect([p.step, p.result, p.promoteTo?.id, p.rows.map((r) => r.action)]).toEqual(["stageEnd", "none", id.c2026, ["GRADUATE", "GRADUATE"]]);
    const plan = rows(p).map((r) => (r.enrollmentId === id.t2 ? { ...r, action: "PROMOTE" as const, sectionId: id.elevenSci, roll: 1 } : r));
    const before = (await db.enrollment.findUniqueOrThrow({ where: { id: id.t1 }, select: { student: { select: { user: { select: { sessionVersion: true } } } } } })).student.user!.sessionVersion;
    expect(await runPromotion(sdb(), S, id.s2026, id.ten, plan, id.admin, now)).toEqual({ ok: true, promoted: 1, detained: 0, graduated: 1 });
    const t1 = await db.enrollment.findUniqueOrThrow({ where: { id: id.t1 }, select: { status: true, student: { select: { status: true, user: { select: { sessionVersion: true } } } } } });
    expect([t1.status, t1.student.status, t1.student.user!.sessionVersion]).toEqual(["GRADUATED", "GRADUATED", before + 1]);
    const t2 = await db.enrollment.findFirstOrThrow({ where: { schoolId: S, sessionId: id.c2026 }, select: { classId: true, groupId: true } });
    expect([t2.classId, t2.groupId]).toEqual([id.eleven, id.science]);
  });
});
