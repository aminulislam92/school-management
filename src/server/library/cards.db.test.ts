// npm run test:db — the library's rules and cards (T16.2): defaults until saved, a save logged once
// (class limits by name), one ACTIVE card per person, LIB-<year>-NNNN numbered by the year it is
// given, the end from the session or months, only studying students and active staff, expired
// worked out from the date.
// T16.3: renew (the number kept, the end moved on), a lost card replaced (a new number, the same
// end), fees on a student's bill (fee type "Library Fee") or in a staff member's dues, logged;
// a section or all staff at once.
// T16.4: what is printed — a section's active cards by roll (only those not printed yet, then all
// as reprints), all staff, one card; a lost card never; another school's nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { LIBRARY_DEFAULTS } from "@/server/services/library";
import { libraryCardsToPrint, markPrinted, printWhich } from "./card-print";
import { issueCard, issueToAll, latestCards, renewAll, renewCard, replaceLostCard } from "./cards";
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
  await db.libraryDue.deleteMany({ where });
  await db.libraryCard.updateMany({ where, data: { replacedById: null } });
  await db.libraryCard.deleteMany({ where });
  await db.invoiceLine.deleteMany({ where: { invoice: where } });
  await db.invoice.deleteMany({ where });
  await db.feeType.deleteMany({ where });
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
    expect(await issueCard(sdb(), S, id.admin, { studentId: id.a }, "2026-03-10")).toEqual({ ok: true, id: expect.any(Number), number: "LIB-2026-0001", expiresOn: "2026-12-31", fee: "none" });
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

describe("giving, renewing, replacing; fees (T16.3)", () => {
  const bills = () => db.invoice.findMany({ where: { schoolId: S }, orderBy: { id: "asc" }, select: { title: true, totalAmount: true, enrollment: { select: { studentId: true } }, feeType: { select: { nameEn: true } } } });

  it("renew: the number kept, the end moved on; the card fee on the student's bill; not again the same day", async () => {
    await saveLibrarySettings(sdb(), S, id.admin, { ...(await getLibrarySettings(sdb())), lostCardFee: "50.00" });
    expect(await renewCard(sdb(), S, id.admin, { studentId: id.a }, "2027-01-10", { withFee: true })).toEqual({ ok: true, id: expect.any(Number), number: "LIB-2026-0001", expiresOn: "2027-07-09", fee: "billed" });
    expect(await renewCard(sdb(), S, id.admin, { studentId: id.a }, "2027-01-10", { withFee: true })).toEqual({ ok: false, error: "notDue" });
    expect((await bills()).map((b) => [b.title, b.totalAmount.toFixed(2), b.enrollment.studentId, b.feeType.nameEn])).toEqual([["লাইব্রেরি কার্ড ফি — LIB-2026-0001", "20.00", id.a, "Library Fee"]]);
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "Invoice" } })).toBe(1);
  });

  it("lost: the old card stops, a new number to the same end; the lost-card fee", async () => {
    const r = await replaceLostCard(sdb(), S, id.admin, { studentId: id.a }, "2027-01-11", { withFee: true });
    expect(r).toEqual({ ok: true, id: expect.any(Number), number: "LIB-2027-0002", expiresOn: "2027-07-09", fee: "billed", old: "LIB-2026-0001" });
    const old = await db.libraryCard.findFirstOrThrow({ where: { schoolId: S, number: "LIB-2026-0001" } });
    expect([old.status, old.replacedById]).toEqual(["LOST", r.ok ? r.id : 0]);
    expect((await bills()).at(-1)?.title).toBe("হারানো লাইব্রেরি কার্ডের ফি — LIB-2027-0002");
    expect(await replaceLostCard(sdb(), S, id.admin, { studentId: id.left }, "2027-01-11")).toEqual({ ok: false, error: "notMember" });
  });

  it("staff: the fee in the library dues (logged); a student with no class this year: no bill, the card still renewed", async () => {
    expect(await replaceLostCard(sdb(), S, id.admin, { staffId: id.staff }, "2027-01-11", { withFee: true })).toMatchObject({ ok: true, fee: "due" });
    const dues = await db.libraryDue.findMany({ where: { schoolId: S }, select: { kind: true, amount: true, status: true, description: true } });
    expect(dues.map((d) => [d.kind, d.amount.toFixed(2), d.status])).toEqual([["LOST_CARD", "50.00", "DUE"]]);
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "LibraryDue" } })).toBe(1);
    expect(await renewCard(sdb(), S, id.admin, { studentId: id.b }, "2027-01-10", { withFee: true })).toEqual({ ok: false, error: "notDue" }); // half a year left
    const d = await db.student.create({ data: { schoolId: S, studentCode: `lc-${run}-8`, nameBn: "ভর্তি বাকি", nameEn: "Not enrolled", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2027-01-02") } });
    expect(await issueCard(sdb(), S, id.admin, { studentId: d.id }, "2027-01-10", { withFee: true })).toMatchObject({ ok: true, fee: "noBill" });
  });

  it("a section at once: cards to those without (the left one never), then everyone renewed later", async () => {
    const c = await db.student.create({ data: { schoolId: S, studentCode: `lc-${run}-9`, nameBn: "নতুন", nameEn: "New", dateOfBirth: new Date("2014-01-01"), gender: "FEMALE", religion: "ISLAM", admissionDate: new Date("2027-01-02") } });
    await db.enrollment.create({ data: { schoolId: S, studentId: c.id, sessionId: id.session, classId: id.cls, sectionId: id.sec, roll: 9 } });
    expect(await issueToAll(sdb(), S, id.admin, { sectionId: id.sec }, "2027-01-12", { withFee: true })).toEqual({ given: 1, had: 1, noBill: 0 });
    expect((await bills()).at(-1)).toMatchObject({ enrollment: { studentId: c.id } });
    expect(await renewAll(sdb(), S, id.admin, { sectionId: id.sec }, "2027-01-12")).toEqual({ renewed: 0, skipped: 2 }); // half a year left on both
    expect(await renewAll(sdb(), S, id.admin, { sectionId: id.sec }, "2027-06-20")).toEqual({ renewed: 2, skipped: 0 }); // within 30 days of the end
    expect(await issueToAll(sdb(), S, id.admin, { staff: true }, "2027-02-01")).toEqual({ given: 0, had: 1, noBill: 0 }); // the inactive one is left out
  });
});

describe("printing (T16.4)", () => {
  it("which cards: the link's card or scope", () => {
    expect([printWhich("7", "section:3"), printWhich(null, "section:3"), printWhich(null, "class:2"), printWhich(null, "staff"), printWhich(null, "section:x"), printWhich("0", null)]).toEqual([
      { cardId: 7 }, { sectionId: 3 }, { classId: 2 }, { staff: true }, null, null,
    ]);
  });

  it("a section's active cards by roll; only the unprinted, then all as reprints; a replacement says so", async () => {
    const fresh = await libraryCardsToPrint(sdb(), { sectionId: id.sec }, true);
    expect(fresh.cards.map((c) => [c.number, c.roll, c.replacement, c.reprint, c.kind])).toEqual([
      ["LIB-2027-0002", 1, true, false, "student"], // took LIB-2026-0001's place
      [expect.stringMatching(/^LIB-2027-/), 9, false, false, "student"],
    ]);
    expect(fresh.cards[0].qrSvg).toContain("<svg");
    expect(fresh.cards[0].barcodeSvg).toContain("<svg");
    await markPrinted(sdb(), fresh.cards.map((c) => c.id));
    expect((await libraryCardsToPrint(sdb(), { sectionId: id.sec }, true)).cards).toEqual([]);
    expect((await libraryCardsToPrint(sdb(), { classId: id.cls }, false)).cards.map((c) => c.reprint)).toEqual([true, true]);
  });

  it("all staff (the inactive left out); one card; a lost card never; another school's nothing", async () => {
    expect((await libraryCardsToPrint(sdb(), { staff: true }, false)).cards.map((c) => [c.kind, c.designation])).toEqual([["staff", "Librarian"]]);
    const lost = await db.libraryCard.findFirstOrThrow({ where: { schoolId: S, number: "LIB-2026-0001" } });
    expect((await libraryCardsToPrint(sdb(), { cardId: lost.id }, false)).cards).toEqual([]);
    const live = await db.libraryCard.findFirstOrThrow({ where: { schoolId: S, number: "LIB-2027-0002" } });
    expect((await libraryCardsToPrint(sdb(), { cardId: live.id }, false)).cards.map((c) => c.number)).toEqual(["LIB-2027-0002"]);
    expect((await libraryCardsToPrint(forSchool(other), { cardId: live.id }, false)).cards).toEqual([]);
  });
});
