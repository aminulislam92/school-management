// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { studentAttendance } from "./student";

const run = Date.now().toString(36);
let S: number;
let other: number; // a second school of this test's own (CI starts from an empty database)
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12";

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SA2 ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sa2-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `sa2-${run}`, nameBn: "ক্যালেন্ডার", nameEn: "Cal School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `sa2-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  other = (await db.school.create({ data: { code: `sa2o-${run}`, nameBn: "অন্য", nameEn: "Other", levels: ["SECONDARY"] } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.y25 = (await db.academicSession.create({ data: { schoolId: S, name: "2025", type: "SCHOOL", startDate: new Date("2025-01-01"), endDate: new Date("2025-12-31") } })).id;
  id.y26 = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI"] } });
  await db.holiday.create({ data: { schoolId: S, date: dateOnly("2026-11-04"), title: "Test Day" } });
  const cls = async (order: number) => (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order } })).id;
  const lastYear = await cls(9); // Class Six
  const thisYear = await cls(10); // Class Seven
  const secOld = (await db.section.create({ data: { schoolId: S, classId: lastYear, name: "A" } })).id;
  const secNow = (await db.section.create({ data: { schoolId: S, classId: thisYear, name: "A" } })).id;
  const s = await db.student.create({ data: { schoolId: S, studentCode: "2025-0001", nameBn: "রহিম", nameEn: "Rahim", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2025-01-05") } });
  id.student = s.id;
  id.noEnroll = (await db.student.create({ data: { schoolId: S, studentCode: "2026-0009", nameBn: "ক", nameEn: "K", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } })).id;
  const e25 = (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.y25, classId: lastYear, sectionId: secOld, roll: 3, status: "PROMOTED" } })).id;
  const e26 = (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.y26, classId: thisYear, sectionId: secNow, roll: 1 } })).id;
  const mark = (enrollmentId: number, d: string, status: "PRESENT" | "ABSENT" | "LATE" | "LEAVE") =>
    db.attendance.create({ data: { schoolId: S, enrollmentId, date: dateOnly(d), status, takenById: actor } });
  await mark(e25, "2025-12-10", "ABSENT");
  await mark(e26, "2026-10-20", "ABSENT");
  await mark(e26, "2026-10-21", "PRESENT");
  await mark(e26, "2026-11-02", "PRESENT");
  await mark(e26, "2026-11-03", "LATE");
  await mark(e26, "2026-11-05", "ABSENT");
  await mark(e26, "2026-11-09", "LEAVE");
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.attendance.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.holiday.deleteMany({ where });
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
  await db.school.delete({ where: { id: other } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("one student's attendance", () => {
  it("this month of the current session: calendar, month and session totals, absent days newest first", async () => {
    const a = (await studentAttendance(sdb(), id.student, undefined, TODAY))!;
    expect([a.session, a.class.nameEn, a.month, a.prev, a.next]).toEqual(["2026", "Class Seven", "2026-11", "2026-10", null]);
    const day = (d: string) => a.calendar.find((x) => x.date === d)!;
    expect([day("2026-11-03").status, day("2026-11-04").off?.kind, day("2026-11-06").off?.kind, day("2026-11-13").future]).toEqual(["LATE", "holiday", "weekly", true]);
    // Dashed "not taken": school days from the first day ever taken (20 Oct) up to today, with nothing saved.
    expect(a.calendar.filter((d) => d.missed).map((d) => d.date.slice(8))).toEqual(["01", "07", "08", "10", "11", "12"]);
    expect(a.monthTally).toEqual({ present: 1, late: 1, absent: 1, leave: 1, marked: 4, rate: 67 });
    expect(a.sessionTally).toEqual({ present: 2, late: 1, absent: 2, leave: 1, marked: 6, rate: 60 });
    expect(a.absentDays).toEqual(["2026-11-05", "2026-10-20"]); // not last year's
    expect(a.months.map((m) => `${m.ym}:${m.rate ?? "-"}:${m.absent}`).slice(-2)).toEqual(["2026-10:50:1", "2026-11:67:1"]);
    expect(a.months.map((m) => m.ym)).toEqual(["2026-10", "2026-11"]); // from the first month with attendance, not the future
    expect(a.sessions.map((s) => s.name)).toEqual(["2026", "2025"]);
  });

  it("a month of an earlier session shows that session's enrollment; months are kept inside the session", async () => {
    const old = (await studentAttendance(sdb(), id.student, "2025-12", TODAY))!;
    expect([old.session, old.class.nameEn, old.month, old.next, old.absentDays]).toEqual(["2025", "Class Six", "2025-12", null, ["2025-12-10"]]);
    expect((await studentAttendance(sdb(), id.student, "2027-03", TODAY))!.month).toBe("2026-12"); // after the session: its last month
    expect((await studentAttendance(sdb(), id.student, "nonsense", TODAY))!.month).toBe("2026-11");
  });

  it("not enrolled anywhere: nothing; another school's student: nothing", async () => {
    expect(await studentAttendance(sdb(), id.noEnroll, undefined, TODAY)).toBeNull();
    expect(await studentAttendance(forSchool(other), id.student, undefined, TODAY)).toBeNull();
  });
});
