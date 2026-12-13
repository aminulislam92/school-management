// npm run test:db — the class routine for printing: a section's grid (times, cells, class
// teacher), every section that has a routine (not the empty ones), a teacher's own week, and what
// the dashboard card offers.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { printChoices, sectionSheets, teacherSheet } from "./routine-print";

const run = Date.now().toString(36);
let S: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `rp-${run}`, nameBn: "রুটিন", nameEn: "Routine", levels: [] } })).id;
  id.user = (await db.user.create({ data: { schoolId: S, email: `rp-${run}@x.test` } })).id;
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), isCurrent: true } })).id;
  const cls = await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } });
  id.A = (await db.section.create({ data: { schoolId: S, classId: cls.id, name: "A" } })).id;
  id.B = (await db.section.create({ data: { schoolId: S, classId: cls.id, name: "B" } })).id; // no routine
  id.math = (await db.subject.create({ data: { schoolId: S, nameBn: "গণিত", nameEn: "Math", code: "109" } })).id;
  id.karim = (await db.staff.create({ data: { schoolId: S, nameEn: "Karim", designation: "Teacher", phone: "01711000001", userId: id.user } })).id;
  await db.classTeacherAssignment.create({ data: { sessionId: id.session, sectionId: id.A, staffId: id.karim } });
  await db.routinePeriod.createMany({ data: [
    { schoolId: S, sessionId: id.session, sectionId: id.A, day: "SUN", periodNo: 2, startTime: "08:40", endTime: "09:20", subjectId: id.math, staffId: id.karim, room: "101" },
    { schoolId: S, sessionId: id.session, sectionId: id.A, day: "MON", periodNo: 1, startTime: "08:00", endTime: "08:40", subjectId: id.math, staffId: null },
  ] });
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.routinePeriod.deleteMany({ where });
  await db.classTeacherAssignment.deleteMany({ where: { section: where } });
  for (const m of ["subject", "section", "schoolClass", "staff", "academicSession", "user"] as const) await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("class routine for printing", () => {
  it("a section's grid; every section with a routine, not the empty ones", async () => {
    const one = await sectionSheets(sdb(), id.A);
    expect(one.days).toHaveLength(7); // no weekly days off set
    const s = one.sheets[0];
    expect(s.kind === "section" && [s.periods.map((p) => `${p.periodNo}:${p.start}`), s.classTeacher?.nameEn, s.session]).toEqual([["1:08:00", "2:08:40"], "Karim", "2026"]);
    expect(s.kind === "section" && s.cells["SUN:2"]).toMatchObject({ subject: { code: "109" }, teacher: { nameEn: "Karim" }, room: "101" });
    expect((await sectionSheets(sdb(), "all")).sheets).toHaveLength(1);
    expect((await sectionSheets(sdb(), id.B)).sheets).toHaveLength(0);
  });

  it("a teacher's own week; the card's choices", async () => {
    const t = (await teacherSheet(sdb(), id.karim))!.sheets[0];
    expect(t.kind === "teacher" && [t.byDay.SUN.map((p) => `${p.start} ${p.section}`), t.byDay.MON.length]).toEqual([["08:40 A"], 0]);
    expect(await teacherSheet(sdb(), 999999999)).toBeNull();
    const c = await printChoices(sdb(), id.user);
    expect([c.sections.map((x) => x.name), c.teaches]).toEqual([["A"], true]);
  });
});
