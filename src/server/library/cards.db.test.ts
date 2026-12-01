// npm run test:db — the library's rules and cards (T16.2): defaults until saved, a save logged once
// (class limits by name), one ACTIVE card per person, LIB-<year>-NNNN numbered by the year it is
// given, the end from the session or months, only studying students and active staff, expired
// worked out from the date.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { LIBRARY_DEFAULTS } from "@/server/services/library";
import { issueCard, latestCards } from "./cards";
import { getLibrarySettings, saveLibrarySettings } from "./settings";

const run = Date.now().toString(36);
let S: number;
let other: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `lc-${run}`, nameBn: "কার্ড স্কুল", nameEn: "Card School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `lc2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } })).id;
  id.sec = (await db.section.create({ data: { schoolId: S, classId: id.cls, name: "ক" } })).id;
  id.admin = (await db.user.create({ data: { schoolId: S, email: `lc-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  const kid = async (n: number, o: { left?: boolean; enrol?: boolean } = {}) => {
    const s = await db.student.create({ data: { schoolId: S, studentCode: `lc-${run}-${n}`, nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01"), status: o.left ? "LEFT" : "ACTIVE" } });
    if (o.enrol !== false) await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.cls, sectionId: id.sec, roll: n } });
    return s.id;
  };
  id.a = await kid(1);
  id.b = await kid(2, { enrol: false });
  id.left = await kid(3, { left: true });
  id.staff = (await db.staff.create({ data: { schoolId: S, nameEn: "Librarian", designation: "Librarian", phone: "01711999001" } })).id;
  id.gone = (await db.staff.create({ data: { schoolId: S, nameEn: "Gone", designation: "Teacher", phone: "01711999002", isActive: false } })).id;
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.libraryCard.deleteMany({ where });
  await db.librarySetting.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.schoolCounter.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  for (const s of [S, other]) await db.school.delete({ where: { id: s } });
});

describe("library rules and cards (T16.2)", () => {
  it("the rules: defaults until saved; a save is logged once, class limits by name", async () => {
    expect(await getLibrarySettings(sdb())).toEqual(LIBRARY_DEFAULTS);
    const s = { ...LIBRARY_DEFAULTS, cardFee: "20.00", finePerDay: "1.00", classLimits: { [String(id.cls)]: 3 } };
    await saveLibrarySettings(sdb(), S, id.admin, s);
    await saveLibrarySettings(sdb(), S, id.admin, s);
    expect(await getLibrarySettings(sdb())).toEqual(s);
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "LibrarySetting" } });
    expect(logs).toHaveLength(1);
    expect(logs[0].after).toEqual({ cardFee: "20.00", finePerDay: "1.00", classLimits: "Six: 3" });
    expect(await getLibrarySettings(forSchool(other))).toEqual(LIBRARY_DEFAULTS);
  });

  it("a card: numbered by its year, to the session's end; one active card each", async () => {
    expect(await issueCard(sdb(), S, id.admin, { studentId: id.a }, "2026-03-10")).toEqual({ ok: true, id: expect.any(Number), number: "LIB-2026-0001", expiresOn: "2026-12-31" });
    expect(await issueCard(sdb(), S, id.admin, { studentId: id.a }, "2026-03-11")).toEqual({ ok: false, error: "hasCard" });
    expect(await issueCard(sdb(), S, id.admin, { staffId: id.staff }, "2026-03-10")).toMatchObject({ ok: true, number: "LIB-2026-0002", expiresOn: "2026-12-31" }); // staff: this year's school session
  });

  it("no session for the student: months; only studying students and active staff; another school's: nobody", async () => {
    await saveLibrarySettings(sdb(), S, id.admin, { ...(await getLibrarySettings(sdb())), validity: "MONTHS", validityMonths: 6 });
    expect(await issueCard(sdb(), S, id.admin, { studentId: id.b }, "2026-03-10")).toMatchObject({ ok: true, number: "LIB-2026-0003", expiresOn: "2026-09-09" });
    expect(await issueCard(sdb(), S, id.admin, { studentId: id.left }, "2026-03-10")).toEqual({ ok: false, error: "notMember" });
    expect(await issueCard(sdb(), S, id.admin, { staffId: id.gone }, "2026-03-10")).toEqual({ ok: false, error: "notMember" });
    expect(await issueCard(forSchool(other), other, id.admin, { studentId: id.a }, "2026-03-10")).toEqual({ ok: false, error: "notMember" });
  });

  it("what a card is on a day: active, or expired after its end; a new year starts its own numbers", async () => {
    const on = async (day: string) => {
      const c = await latestCards(sdb(), { studentIds: [id.a, id.b, id.left], staffIds: [id.staff] }, day);
      return [c.student.get(id.a)?.state, c.student.get(id.b)?.state, c.student.get(id.left), c.staff.get(id.staff)?.state];
    };
    expect(await on("2026-09-09")).toEqual(["ACTIVE", "ACTIVE", undefined, "ACTIVE"]);
    expect(await on("2026-09-10")).toEqual(["ACTIVE", "EXPIRED", undefined, "ACTIVE"]);
    await db.libraryCard.updateMany({ where: { schoolId: S, studentId: id.b }, data: { status: "REPLACED" } }); // as T16.3 will on renewal
    expect(await issueCard(sdb(), S, id.admin, { studentId: id.b }, "2027-01-02")).toMatchObject({ ok: true, number: "LIB-2027-0001" });
  });
});
