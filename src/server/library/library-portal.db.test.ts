// npm run test:db — T16.6: the portal's library page (card, books out, the fine so far), the
// library's bell (due soon, late weekly, card ending; once each) and a student's TC (the card is
// cancelled and comes back on undo; books out are logged, or stop the TC when the school says so).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { LIBRARY_DEFAULTS } from "@/server/services/library";
import { issueTc, undoTc } from "@/server/students/leaving";
import { TcInput } from "@/server/students/leaving-schema";
import { parseBook, parseCopySpec } from "./book-schema";
import { createBook } from "./books";
import { issueCard } from "./cards";
import { TC_CARD_NOTE } from "./leaving";
import { libraryNoticesFor } from "./library-job";
import { lendBook } from "./loans";
import { familyLibrary } from "./portal";
import { saveLibrarySettings } from "./settings";

const run = Date.now().toString(36);
let S: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const copy = async (acc: string) => (await db.bookCopy.findFirstOrThrow({ where: { schoolId: S, accessionNo: acc } })).id;
const settings = { ...LIBRARY_DEFAULTS, studentLimit: 3, finePerDay: "2.00", studentLoanDays: 14, staffLoanDays: 30 };

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `lp-${run}`, nameBn: "পোর্টাল লাইব্রেরি", nameEn: "Portal Library", levels: [] } })).id;
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "অষ্টম", nameEn: "Eight", level: "SECONDARY", order: 11 } })).id;
  id.sec = (await db.section.create({ data: { schoolId: S, classId: id.cls, name: "ক" } })).id;
  id.admin = (await db.user.create({ data: { schoolId: S, email: `lp-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  id.studentUser = (await db.user.create({ data: { schoolId: S, email: `lps-${run}@x.test`, roles: { create: [{ role: "STUDENT" }] } } })).id;
  id.staffUser = (await db.user.create({ data: { schoolId: S, email: `lpt-${run}@x.test`, roles: { create: [{ role: "TEACHER" }] } } })).id;
  const s = await db.student.create({ data: { schoolId: S, studentCode: `lp-${run}-1`, nameBn: "রাফি", nameEn: "Rafi", dateOfBirth: new Date("2012-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01"), userId: id.studentUser } });
  await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.cls, sectionId: id.sec, roll: 1 } });
  id.s1 = s.id;
  id.staff = (await db.staff.create({ data: { schoolId: S, nameEn: "Teacher", designation: "Teacher", phone: "01711777002", userId: id.staffUser } })).id;
  await saveLibrarySettings(sdb(), S, id.admin, settings);
  const b = parseBook((k) => ({ title: "আম আঁটির ভেঁপু" })[k as "title"] ?? null);
  const c = parseCopySpec((k) => ({ accessions: "1-3" })[k as "accessions"] ?? null);
  if (!b.ok || !c.ok) throw new Error("setup");
  await createBook(sdb(), S, b.value, c.value);
  for (const h of [{ studentId: id.s1 }, { staffId: id.staff }]) {
    const card = await issueCard(sdb(), S, id.admin, h, "2026-03-01");
    if (!card.ok) throw new Error(card.error);
  }
  // the student: one returned late in March, one out now (due 12-24); the staff member: one late since 12-01
  const first = await lendBook(sdb(), S, id.admin, { studentId: id.s1 }, await copy("1"), "2026-03-01");
  if (!first.ok) throw new Error("lend");
  await db.bookLoan.update({ where: { id: first.loanId }, data: { returnedOn: new Date("2026-03-18"), lateDays: 3 } });
  await db.bookCopy.update({ where: { id: await copy("1") }, data: { status: "AVAILABLE" } });
  const out = await lendBook(sdb(), S, id.admin, { studentId: id.s1 }, await copy("2"), "2026-12-10");
  const staff = await lendBook(sdb(), S, id.admin, { staffId: id.staff }, await copy("3"), "2026-11-01");
  if (!out.ok || !staff.ok) throw new Error("lend");
  id.loan = out.loanId;
  id.staffLoan = staff.loanId;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.notification.deleteMany({ where });
  await db.libraryDue.deleteMany({ where });
  await db.bookLoan.deleteMany({ where });
  await db.libraryCard.updateMany({ where, data: { replacedById: null } });
  await db.libraryCard.deleteMany({ where });
  await db.bookCopy.deleteMany({ where });
  await db.book.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
});

describe("the portal's library (T16.6)", () => {
  it("the card, the books out (late → the fine so far), the books returned", async () => {
    const onTime = await familyLibrary(sdb(), id.s1, "2026-12-20");
    expect(onTime.card).toEqual({ number: "LIB-2026-0001", issuedOn: "2026-03-01", expiresOn: "2026-12-31", state: "ACTIVE" });
    expect(onTime.out).toEqual([expect.objectContaining({ accessionNo: "2", dueOn: "2026-12-24", late: 0, fine: "0.00" })]);
    expect(onTime.returned).toEqual([expect.objectContaining({ returnedOn: "2026-03-18", late: 3 })]);
    expect((await familyLibrary(sdb(), id.s1, "2026-12-27")).out[0]).toMatchObject({ late: 3, fine: "6.00" });
  });

  it("the bell: due soon, late, card ending — each once; the student's link goes to the portal", async () => {
    // the student's book due in 2 days and card in 9; the staff book 21 days late and their card in 9
    // (a staff card also runs to the school session's end with "session" validity)
    expect(await libraryNoticesFor(sdb(), S, "2026-12-22", { students: true })).toBe(4);
    expect(await libraryNoticesFor(sdb(), S, "2026-12-22", { students: true })).toBe(0); // already told
    const rows = await db.notification.findMany({ where: { schoolId: S }, orderBy: { id: "asc" }, select: { userId: true, kind: true, params: true, link: true, refKey: true } });
    expect(rows).toEqual(expect.arrayContaining([
      { userId: id.studentUser, kind: "library.dueSoon", params: { who: "child", name: "রাফি", title: "আম আঁটির ভেঁপু", days: 2 }, link: "/portal/library", refKey: `lib-due:${id.loan}` },
      { userId: id.studentUser, kind: "library.cardEnding", params: { who: "child", name: "রাফি", card: "LIB-2026-0001", days: 9 }, link: "/portal/library", refKey: expect.stringMatching(/^lib-card:\d+:2026-12-31$/) },
      { userId: id.staffUser, kind: "library.late", params: { who: "self", name: "", title: "আম আঁটির ভেঁপু", days: 21 }, link: null, refKey: `lib-late:${id.staffLoan}:2` },
      { userId: id.staffUser, kind: "library.cardEnding", params: { who: "self", name: "", card: "LIB-2026-0002", days: 9 }, link: null, refKey: expect.stringMatching(/^lib-card:\d+:2026-12-31$/) },
    ]));
    // without the portal module: only the staff member's new week of lateness (their card was told already)
    expect(await libraryNoticesFor(sdb(), S, "2026-12-29", { students: false })).toBe(1);
  });

  it("TC: the card is cancelled and the books logged; undo brings the card back", async () => {
    const now = new Date("2026-12-28T06:00:00Z");
    expect(await issueTc(sdb(), S, id.s1, TcInput.parse({ kind: "DROPOUT", leftOn: "2026-12-28", reason: "পড়া ছেড়ে দিয়েছে" }), id.admin, now)).toEqual({ ok: true });
    expect(await db.libraryCard.findFirstOrThrow({ where: { studentId: id.s1 }, select: { status: true, note: true } })).toEqual({ status: "CANCELLED", note: TC_CARD_NOTE });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "TC" }, select: { after: true } });
    expect(log.after).toMatchObject({ libraryCardCancelled: "LIB-2026-0001", libraryBooksOut: "2 আম আঁটির ভেঁপু" });
    expect(await undoTc(sdb(), S, id.s1, id.admin, now)).toEqual({ ok: true });
    expect(await db.libraryCard.findFirstOrThrow({ where: { studentId: id.s1 }, select: { status: true, note: true } })).toEqual({ status: "ACTIVE", note: null });
  });

  it("TC: when the school says so, a book still out stops it", async () => {
    await saveLibrarySettings(sdb(), S, id.admin, { ...settings, tcBlocks: true });
    const r = await issueTc(sdb(), S, id.s1, TcInput.parse({ kind: "DROPOUT", leftOn: "2026-12-28", reason: "পড়া ছেড়ে দিয়েছে" }), id.admin, new Date("2026-12-28T06:00:00Z"));
    expect(r).toEqual({ ok: false, errors: { form: "libraryBooks:1" } });
    expect((await db.student.findUniqueOrThrow({ where: { id: id.s1 } })).status).toBe("ACTIVE");
  });
});
