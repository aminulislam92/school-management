// npm run test:db — students from the punches (T23.6): PRESENT, or LATE after the section's late
// time; a way not allowed for students doesn't count; a teacher's day is never changed; counted
// again changes nothing; "reached school" / "left" SMS to the guardian once a day each, only for
// recent punches, with the school's template.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { ensureIdentities } from "./people";
import { computeStudentDays, punchSmsNow } from "./student-days";

const run = Date.now().toString(36);
const DAY = "2026-11-12";
let S: number;
let actor: number;
let planId: number;
let device: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const school = () => ({ id: S, nameBn: "ডেমো বিদ্যালয়", nameEn: "Demo School" });
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00+06:00`);
const rowOf = (k: string) => db.attendance.findFirst({ where: { enrollmentId: id[k], date: dateOnly(DAY) } });
const punch = async (k: string, hhmm: string, method: string) => {
  const e = await db.enrollment.findUniqueOrThrow({ where: { id: id[k] }, select: { studentId: true } });
  const pin = (await db.attendanceIdentity.findFirstOrThrow({ where: { studentId: e.studentId } })).pin;
  await db.attendancePunch.create({ data: { schoolId: S, deviceId: device, pin: String(pin), punchedAt: at(hhmm), verify: 15, method } });
};
const msgs = () => db.smsMessage.findMany({ where: { schoolId: S }, orderBy: { id: "asc" }, select: { to: true, body: true, purpose: true, refKey: true } });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SD ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance", "sms", "timeAttendance"] } })).id;
  actor = (await db.user.create({ data: { email: `sdx-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `sdx-${run}`, nameBn: "ডেমো বিদ্যালয়", nameEn: "Demo School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `sdx-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 100 } });
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  const session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const cls = await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } });
  const section = (await db.section.create({ data: { schoolId: S, classId: cls.id, name: "ক" } })).id;
  let n = 0;
  const student = async (nameBn: string, phone: string) => {
    n++;
    const s = await db.student.create({ data: { schoolId: S, studentCode: `2026-${n}`, nameBn, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } });
    const g = await db.guardian.create({ data: { schoolId: S, name: "G", phone } });
    await db.studentGuardian.create({ data: { studentId: s.id, guardianId: g.id, relation: "FATHER", isPrimary: true } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: session, classId: cls.id, sectionId: section, roll: n } })).id;
  };
  id.rahim = await student("রহিম", "01711000001");
  id.late = await student("দেরি", "01711000002");
  id.finger = await student("আঙুল", "01711000003");
  id.teacher = await student("শিক্ষকের", "01711000004");
  device = (await db.attendanceDevice.create({ data: { schoolId: S, serial: `ST${run}`, name: "গেট" } })).id;
  await ensureIdentities(sdb(), S);
  await db.timeAttendanceSetting.create({ data: { schoolId: S, smsArrival: true, smsDeparture: true } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.smsMessage.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
  await db.attendance.deleteMany({ where });
  for (const m of ["attendancePunch", "attendanceIdentity", "attendanceDevice", "timeAttendanceSetting", "enrollment"] as const) await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  await db.studentGuardian.deleteMany({ where: { student: where } });
  for (const m of ["guardian", "student", "section", "auditLog", "subscription", "staff"] as const) await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  for (const m of ["academicSession", "smsTemplate", "leaveType", "feeType", "group"] as const) await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
});

describe("students from punches (T23.6)", () => {
  it("present / late by the section's time; a way not allowed doesn't count; the teacher's day stays", async () => {
    await db.attendance.create({ data: { schoolId: S, enrollmentId: id.teacher, date: dateOnly(DAY), status: "ABSENT", takenById: actor } });
    await punch("rahim", "08:05", "FACE");
    await punch("rahim", "14:00", "FACE");
    await punch("late", "08:30", "CARD"); // late after 08:15 (the morning default)
    await punch("finger", "08:00", "FINGER"); // students: face or card (the default)
    await punch("teacher", "08:10", "FACE");
    const r = await computeStudentDays(sdb(), S, DAY, DAY);
    expect(r.changed).toBe(2);
    expect(await rowOf("rahim")).toMatchObject({ status: "PRESENT", source: "MACHINE", takenById: null, inAt: at("08:05"), outAt: at("14:00") });
    expect(await rowOf("late")).toMatchObject({ status: "LATE", outAt: null });
    expect(await rowOf("finger")).toBeNull();
    expect(await rowOf("teacher")).toMatchObject({ status: "ABSENT", source: "MANUAL" });
    expect(r.arrived.map((a) => a.enrollmentId).sort()).toEqual([id.rahim, id.late, id.teacher].sort());
    expect((await computeStudentDays(sdb(), S, DAY, DAY)).changed).toBe(0);
  });

  it("the guardian's SMS: arrived once a day; left once it happened; old punches never", async () => {
    const days = await computeStudentDays(sdb(), S, DAY, DAY);
    expect(await punchSmsNow(sdb(), school(), DAY, days, at("09:00"))).toEqual({ arrived: 3, departed: 0 });
    expect(await punchSmsNow(sdb(), school(), DAY, days, at("09:05"))).toEqual({ arrived: 0, departed: 0 });
    expect(await punchSmsNow(sdb(), school(), DAY, days, at("14:10"))).toEqual({ arrived: 0, departed: 1 });
    const m = await msgs();
    expect(m.map((x) => [x.purpose, x.refKey])).toContainEqual(["ATTENDANCE", `departed:${id.rahim}:${DAY}`]);
    expect(m.find((x) => x.refKey === `arrived:${id.rahim}:${DAY}`)?.body).toBe("রহিম (ষষ্ঠ শ্রেণি-ক) আজ সকাল ৮:০৫-এ স্কুলে পৌঁছেছে। - ডেমো বিদ্যালয়");
    // a machine that was offline: its arrivals come hours later — no SMS
    await db.smsMessage.deleteMany({ where: { schoolId: S } });
    expect(await punchSmsNow(sdb(), school(), DAY, days, at("12:30"))).toEqual({ arrived: 0, departed: 0 });
  });
});
