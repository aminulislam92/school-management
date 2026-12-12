// npm run test:db — the time attendance demo (T23.9): PINs, two machines, enrolment, punches over
// the last school days and the days counted; a second run adds nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { fillTimeAttendanceDemo, fixedRandom } from "./time-attendance-demo";

const run = Date.now().toString(36).toUpperCase();
const NOW = new Date("2026-12-10T16:00:00+06:00");
let S: number;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `tad-${run}`.toLowerCase(), nameBn: "ডেমো", nameEn: "Demo", levels: [] } })).id;
  for (const nameEn of ["Anna", "Bilal", "Chad", "Dina", "Emon", "Farid", "Gazi"]) {
    await db.staff.create({ data: { schoolId: S, nameEn, designation: "Teacher", phone: `0171${Math.floor(Math.random() * 1e7)}`.slice(0, 11) } });
  }
  const session = await db.academicSession.create({ data: { schoolId: S, name: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), isCurrent: true } });
  const cls = await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } });
  const sec = await db.section.create({ data: { schoolId: S, classId: cls.id, name: "A" } });
  for (let i = 1; i <= 10; i++) {
    const st = await db.student.create({ data: { schoolId: S, studentCode: `D${i}-${run}`, nameBn: `ছাত্র ${i}`, nameEn: `Student ${i}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
    await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: session.id, classId: cls.id, sectionId: sec.id, roll: i } });
  }
});

afterAll(async () => {
  const where = { schoolId: S };
  for (const m of ["attendance", "staffAttendance", "attendancePunch", "attendanceIdentity", "attendanceDevice", "timeAttendanceSetting", "enrollment", "student", "section", "schoolClass", "academicSession", "staff"] as const) {
    await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  }
  await db.school.delete({ where: { id: S } });
});

describe("time attendance demo (T23.9)", () => {
  it("a fixed made-up random", () => {
    expect(fixedRandom(1, 2, 3)).toBe(fixedRandom(1, 2, 3));
    expect(fixedRandom(1, 2, 3)).not.toBe(fixedRandom(1, 2, 4));
    expect(fixedRandom(5, 6)).toBeGreaterThanOrEqual(0);
    expect(fixedRandom(5, 6)).toBeLessThan(1);
  });

  it("PINs, machines, enrolment, punches and days; again adds nothing", async () => {
    const r = await fillTimeAttendanceDemo(S, NOW);
    expect([r.pins, r.devices]).toEqual([17, 2]);
    expect(r.enrolled).toBeGreaterThan(10);
    expect(r.punches).toBeGreaterThan(200);
    expect(r.staffDays).toBeGreaterThan(30);
    expect(r.studentDays).toBeGreaterThan(50);
    expect(await db.staffAttendance.count({ where: { schoolId: S, source: "MACHINE", status: "LATE" } })).toBeGreaterThan(0);
    expect(await db.attendancePunch.count({ where: { schoolId: S, punchedAt: { gt: NOW } } })).toBe(0); // nothing from the future
    const again = await fillTimeAttendanceDemo(S, NOW);
    expect(again).toEqual({ pins: 0, devices: 0, enrolled: 0, punches: 0, staffDays: 0, studentDays: 0 });
  });
});
