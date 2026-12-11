// npm run test:db — time attendance's reports (T23.7): today's board (staff in / late / not yet /
// leave, students in, machines online, latest punches and whether they counted), the staff's month
// with minutes and hours, a section's day, a staff member's own month.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { ensureIdentities } from "./people";
import { liveBoard, myStaffMonth, sectionDay, staffMonth } from "./reports";

const run = Date.now().toString(36).toUpperCase();
const DAY = "2026-11-02";
const NOW = new Date(`${DAY}T10:00:00+06:00`);
let S: number;
let section: number;
let enrollment: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00+06:00`);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `tr-${run}`.toLowerCase(), nameBn: "রিপোর্ট", nameEn: "Reports", levels: [] } })).id;
  const staff = (nameEn: string) => db.staff.create({ data: { schoolId: S, nameEn, designation: "Teacher", phone: `0171${Math.floor(Math.random() * 1e7)}`.slice(0, 11) } }).then((s) => s.id);
  id.anna = await staff("Anna");
  id.bilal = await staff("Bilal");
  id.chad = await staff("Chad");
  const session = await db.academicSession.create({ data: { schoolId: S, name: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), isCurrent: true } });
  const cls = await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } });
  section = (await db.section.create({ data: { schoolId: S, classId: cls.id, name: "A" } })).id;
  const st = await db.student.create({ data: { schoolId: S, studentCode: `R-${run}`, nameBn: "রহিম", nameEn: "Rahim", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
  enrollment = (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: session.id, classId: cls.id, sectionId: section, roll: 1 } })).id;
  await ensureIdentities(sdb(), S);
  const device = await db.attendanceDevice.create({ data: { schoolId: S, serial: `TR${run}`, name: "গেট", lastSeenAt: new Date(NOW.getTime() - 60_000) } });
  await db.attendanceDevice.create({ data: { schoolId: S, serial: `TR2${run}`, name: "অফিস" } }); // never seen
  const pin = async (staffId: number) => String((await db.attendanceIdentity.findFirstOrThrow({ where: { staffId } })).pin);
  await db.attendancePunch.createMany({ data: [
    { schoolId: S, deviceId: device.id, pin: await pin(id.anna), punchedAt: at("07:55"), verify: 1, method: "FINGER" },
    { schoolId: S, deviceId: device.id, pin: await pin(id.bilal), punchedAt: at("08:30"), verify: 4, method: "CARD" }, // staff: finger or face
    { schoolId: S, deviceId: device.id, pin: "99999", punchedAt: at("09:00"), verify: 1, method: "FINGER" },
  ] });
  const date = dateOnly(DAY);
  await db.staffAttendance.createMany({ data: [
    { schoolId: S, staffId: id.anna, date, status: "PRESENT", source: "MACHINE", inAt: at("07:55"), outAt: at("13:05"), workedMinutes: 310 },
    { schoolId: S, staffId: id.bilal, date, status: "LATE", source: "MACHINE", inAt: at("09:40"), lateMinutes: 100, halfDay: true },
    { schoolId: S, staffId: id.anna, date: dateOnly("2026-11-03"), status: "LATE", source: "MACHINE", inAt: at("08:25"), outAt: at("12:40"), lateMinutes: 25, earlyMinutes: 20, workedMinutes: 255 },
  ] });
  await db.attendance.create({ data: { schoolId: S, enrollmentId: enrollment, date, status: "LATE", source: "MACHINE", inAt: at("08:20") } });
});

afterAll(async () => {
  const where = { schoolId: S };
  for (const m of ["attendance", "staffAttendance", "attendancePunch", "attendanceIdentity", "attendanceDevice", "enrollment", "student", "section", "schoolClass", "academicSession", "staff"] as const) {
    await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  }
  await db.school.delete({ where: { id: S } });
});

describe("time attendance reports (T23.7)", () => {
  it("today's board", async () => {
    const b = await liveBoard(sdb(), DAY, NOW);
    expect(b.staff).toEqual({ total: 3, present: 1, late: 1, absent: 0, leave: 0, notYet: 1 });
    expect(b.students).toEqual({ total: 1, in: 1, late: 1 });
    expect(b.devices).toEqual({ total: 2, online: 1, offline: ["অফিস"] });
    expect(b.punches.map((p) => [p.who?.nameEn ?? null, p.counted])).toEqual([[null, false], ["Bilal", false], ["Anna", true]]);
  });

  it("the staff's month: totals, minutes, hours, half days", async () => {
    const m = await staffMonth(sdb(), "2026-11", "2026-11-30");
    const anna = m.staff.find((s) => s.id === id.anna)!;
    expect([anna.tally.present, anna.tally.late, anna.lateMinutes, anna.earlyMinutes, anna.workedMinutes, anna.halfDays]).toEqual([1, 1, 25, 20, 565, 0]);
    expect(m.staff.find((s) => s.id === id.bilal)).toMatchObject({ halfDays: 1, lateMinutes: 100, workedMinutes: 0 });
  });

  it("a section's day and a staff member's own month", async () => {
    expect((await sectionDay(sdb(), section, DAY)).map((r) => [r.nameEn, r.day?.status, r.day?.inAt?.toISOString()])).toEqual([["Rahim", "LATE", at("08:20").toISOString()]]);
    const mine = await myStaffMonth(sdb(), id.anna, "2026-11");
    expect(mine.days.map((d) => d.date)).toEqual(["2026-11-03", "2026-11-02"]);
    expect([mine.workedMinutes, mine.lateMinutes]).toEqual([565, 25]);
  });
});
