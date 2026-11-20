// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { deleteFeeType, FeeTypeInput, listFeeTypes, saveFeeType, setFeeTypeActive } from "./fee-types";
import { cellKey, copyStructures, saveStructures, structureGrid } from "./structures";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const input = (nameEn: string, frequency = "MONTHLY", nameBn = nameEn) => FeeTypeInput.parse({ nameBn, nameEn, frequency });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `FS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `fs-${run}@x.test` } })).id;
  const make = async (code: string, levels: string[]) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ফি", nameEn: "Fee School", eiin: "", board: "", levels, phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`fs-${run}`, ["SECONDARY", "HIGHER_SECONDARY"]);
  other = await make(`fs2-${run}`, ["SECONDARY"]);
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  const session = (name: string, type: "SCHOOL" | "COLLEGE", y: number) =>
    db.academicSession.create({ data: { schoolId: S, name, type, startDate: new Date(`${y}-01-01`), endDate: new Date(`${y}-12-31`) } }).then((s) => s.id);
  id.s25 = await session("2025", "SCHOOL", 2025);
  id.s26 = await session("2026", "SCHOOL", 2026);
  id.college = await session("2026-27", "COLLEGE", 2026);
  const cls = async (order: number) => (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order } })).id;
  id.six = await cls(9);
  id.seven = await cls(10);
  id.eight = await cls(11);
  id.nine = await cls(12);
  id.eleven = await cls(14);
  await db.schoolClass.update({ where: { id: id.nine }, data: { hasGroups: true } });
  id.science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" } })).id;
  const ft = async (nameEn: string) => (await db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn } })).id;
  id.tuition = await ft("Monthly Tuition");
  id.admission = await ft("Admission Fee");
  id.otherTuition = (await db.feeType.findFirstOrThrow({ where: { schoolId: other, nameEn: "Monthly Tuition" } })).id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.feeStructure.deleteMany({ where });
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

describe("fee types", () => {
  it("a new school has the default types; names must be unique", async () => {
    expect((await listFeeTypes(sdb())).map((t) => `${t.nameEn}:${t.frequency}`)).toEqual(["Admission Fee:ONE_TIME", "Session Fee:ONE_TIME", "Monthly Tuition:MONTHLY", "Exam Fee:EXAM"]);
    const r = await saveFeeType(sdb(), S, null, input("Library Fee", "ONE_TIME", "লাইব্রেরি ফি"), actor);
    expect(r.ok).toBe(true);
    id.library = r.ok ? r.id! : 0;
    expect(await saveFeeType(sdb(), S, null, input("Library Fee", "ONE_TIME", "অন্য"), actor)).toEqual({ ok: false, error: "nameTaken", field: "nameEn" });
    expect(await saveFeeType(sdb(), S, null, input("Other", "ONE_TIME", "লাইব্রেরি ফি"), actor)).toEqual({ ok: false, error: "nameTaken", field: "nameEn" });
    expect(FeeTypeInput.safeParse({ nameBn: "x", nameEn: "x", frequency: "YEARLY" }).success).toBe(false);
  });

  it("an unused type can change anything or be deleted; another school's type is not found", async () => {
    expect(await saveFeeType(sdb(), S, id.library, input("Library Fee", "MONTHLY", "লাইব্রেরি ফি"), actor)).toEqual({ ok: true, id: id.library });
    expect(await saveFeeType(sdb(), S, id.otherTuition, input("Hack"), actor)).toEqual({ ok: false, error: "notFound", field: "form" });
    expect(await deleteFeeType(sdb(), S, id.otherTuition, actor)).toEqual({ ok: false, error: "notFound" });
    expect(await deleteFeeType(sdb(), S, id.library, actor)).toEqual({ ok: true });
    expect((await listFeeTypes(sdb())).some((t) => t.nameEn === "Library Fee")).toBe(false);
  });
});

describe("fee amounts", () => {
  it("the grid shows the session's classes: school classes for a school session, 11–12 for a college one", async () => {
    const g = (await structureGrid(sdb(), id.s26))!;
    expect(g.classes.map((c) => c.nameEn)).toEqual(["Class Six", "Class Seven", "Class Eight", "Class Nine", "Class Ten"]);
    expect((await structureGrid(sdb(), id.college))!.classes.map((c) => c.nameEn)).toEqual(["Class Eleven", "Class Twelve"]);
    expect(await structureGrid(forSchool(other), id.s26)).toBeNull();
  });

  it("saves amounts as exact decimals, with a group override, and logs readable changes", async () => {
    const cells = {
      [cellKey(id.six, null, id.tuition)]: "৫০০",
      [cellKey(id.six, null, id.admission)]: "2,000",
      [cellKey(id.nine, null, id.tuition)]: "700",
      [cellKey(id.nine, id.science, id.tuition)]: "800.5",
      [cellKey(id.nine, null, id.admission)]: "",
    };
    expect(await saveStructures(sdb(), S, id.s26, cells, actor)).toEqual({ ok: true, changed: 4 });
    const g = (await structureGrid(sdb(), id.s26))!;
    expect(g.amounts).toEqual({
      [cellKey(id.six, null, id.tuition)]: "500.00",
      [cellKey(id.six, null, id.admission)]: "2000.00",
      [cellKey(id.nine, null, id.tuition)]: "700.00",
      [cellKey(id.nine, id.science, id.tuition)]: "800.50",
    });
    expect(await saveStructures(sdb(), S, id.s26, cells, actor)).toEqual({ ok: true, changed: 0 });
    // Change one, clear one.
    expect(await saveStructures(sdb(), S, id.s26, { ...cells, [cellKey(id.six, null, id.tuition)]: "550", [cellKey(id.nine, id.science, id.tuition)]: "" }, actor)).toEqual({ ok: true, changed: 2 });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "FeeStructure" }, orderBy: { id: "desc" } });
    expect([log.entityId, log.before, log.after]).toEqual([
      "session 2026",
      { "Class Six · Monthly Tuition": "500.00", "Class Nine · Science · Monthly Tuition": "800.50" },
      { "Class Six · Monthly Tuition": "550.00", "Class Nine · Science · Monthly Tuition": null },
    ]);
    const row = await db.feeStructure.findFirstOrThrow({ where: { sessionId: id.s26, classId: id.six, feeTypeId: id.tuition } });
    expect(row.amount.toFixed(2)).toBe("550.00");
  });

  it("all bad amounts are reported at once and nothing is saved; foreign or hidden boxes are refused", async () => {
    const r = await saveStructures(sdb(), S, id.s26, { [cellKey(id.six, null, id.tuition)]: "999", [cellKey(id.seven, null, id.tuition)]: "-5", [cellKey(id.eight, null, id.admission)]: "12.345" }, actor);
    expect(r).toEqual({ ok: false, error: "amount", cells: [cellKey(id.seven, null, id.tuition), cellKey(id.eight, null, id.admission)] });
    expect((await structureGrid(sdb(), id.s26))!.amounts[cellKey(id.six, null, id.tuition)]).toBe("550.00");
    expect(await saveStructures(sdb(), S, id.s26, { [cellKey(id.six, null, id.otherTuition)]: "1" }, actor)).toEqual({ ok: false, error: "cell" }); // other school's type
    expect(await saveStructures(sdb(), S, id.s26, { [cellKey(id.eleven, null, id.tuition)]: "1" }, actor)).toEqual({ ok: false, error: "cell" }); // college class in a school session
    expect(await saveStructures(sdb(), S, id.s26, { [cellKey(id.six, id.science, id.tuition)]: "1" }, actor)).toEqual({ ok: false, error: "cell" }); // Six has no groups
    expect(await saveStructures(forSchool(other), other, id.s26, {}, actor)).toEqual({ ok: false, error: "session" });
  });

  it("a type with amounts is in use: its frequency is locked and it can't be deleted, only switched off", async () => {
    expect(await saveFeeType(sdb(), S, id.tuition, input("Monthly Tuition", "ONE_TIME", "মাসিক বেতন"), actor)).toEqual({ ok: false, error: "frequencyLocked", field: "frequency" });
    expect(await saveFeeType(sdb(), S, id.tuition, input("Tuition", "MONTHLY", "বেতন"), actor)).toEqual({ ok: true, id: id.tuition }); // rename is fine
    expect(await deleteFeeType(sdb(), S, id.tuition, actor)).toEqual({ ok: false, error: "feeTypeUsed" });
    expect(await setFeeTypeActive(sdb(), S, id.admission, false, actor)).toEqual({ ok: true });
    expect((await structureGrid(sdb(), id.s26))!.feeTypes.map((t) => t.nameEn)).not.toContain("Admission Fee"); // off: not in the grid
    expect(await saveStructures(sdb(), S, id.s26, { [cellKey(id.six, null, id.admission)]: "1" }, actor)).toEqual({ ok: false, error: "cell" });
    await setFeeTypeActive(sdb(), S, id.admission, true, actor);
  });

  it("copies the previous session into empty boxes only", async () => {
    expect(await saveStructures(sdb(), S, id.s25, { [cellKey(id.six, null, id.tuition)]: "450", [cellKey(id.seven, null, id.tuition)]: "460" }, actor)).toEqual({ ok: true, changed: 2 });
    expect(await copyStructures(sdb(), S, id.s25, id.s26, actor)).toEqual({ ok: true, changed: 1 }); // Six already has 550
    const g = (await structureGrid(sdb(), id.s26))!;
    expect([g.amounts[cellKey(id.six, null, id.tuition)], g.amounts[cellKey(id.seven, null, id.tuition)]]).toEqual(["550.00", "460.00"]);
    expect(await copyStructures(sdb(), S, id.s25, id.s26, actor)).toEqual({ ok: true, changed: 0 });
    expect(await copyStructures(sdb(), S, id.s25, id.college, actor)).toEqual({ ok: false, error: "session" });
  });
});
