// npm run test:db — the library's reports (T16.7): books out and late (with the fine so far), the
// most read in a period, lost books (who had it last), members' cards by filter and scope, lost /
// replaced cards, and what is still owed (a student's library bill, a staff member's due).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { LIBRARY_DEFAULTS } from "@/server/services/library";
import { parseBook, parseCopySpec } from "./book-schema";
import { createBook, updateCopy } from "./books";
import { issueCard, replaceLostCard } from "./cards";
import { lendBook, returnBook } from "./loans";
import { libraryOwed, loansOut, lostBooks, lostCards, memberCardsReport, mostRead } from "./reports";
import { saveLibrarySettings } from "./settings";

const run = Date.now().toString(36);
const TODAY = "2026-04-20";
let S: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const copy = async (acc: string) => (await db.bookCopy.findFirstOrThrow({ where: { schoolId: S, accessionNo: acc } })).id;
const code = (n: number) => `rp-${run}-${n}`;

async function lend(h: { studentId: number } | { staffId: number }, acc: string, on: string) {
  const r = await lendBook(sdb(), S, id.admin, h, await copy(acc), on);
  if (!r.ok) throw new Error(`lend ${acc}: ${r.reasons.join(",")}`);
  return r.loanId;
}

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `rp-${run}`, nameBn: "রিপোর্ট স্কুল", nameEn: "Report School", levels: [] } })).id;
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "সপ্তম", nameEn: "Seven", level: "SECONDARY", order: 10 } })).id;
  id.sec = (await db.section.create({ data: { schoolId: S, classId: id.cls, name: "ক" } })).id;
  id.admin = (await db.user.create({ data: { schoolId: S, email: `rp-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  for (const n of [1, 2, 3]) {
    const s = await db.student.create({ data: { schoolId: S, studentCode: code(n), nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2013-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
    await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.cls, sectionId: id.sec, roll: n } });
    id[`s${n}`] = s.id;
  }
  id.staff = (await db.staff.create({ data: { schoolId: S, nameEn: "Librarian Too", designation: "Teacher", phone: "01711777003" } })).id;
  await saveLibrarySettings(sdb(), S, id.admin, { ...LIBRARY_DEFAULTS, studentLimit: 3, finePerDay: "2.00", staffFinePerDay: "5.00", overdueBlocks: false });
  for (const [title, accessions] of [["পথের পাঁচালী", "1-3"], ["অপরাজিত", "4-6"]]) {
    const b = parseBook((k) => ({ title })[k as "title"] ?? null);
    const c = parseCopySpec((k) => ({ accessions })[k as "accessions"] ?? null);
    if (!b.ok || !c.ok) throw new Error("setup");
    await createBook(sdb(), S, b.value, c.value);
  }
  for (const h of [{ studentId: id.s1 }, { studentId: id.s2 }, { staffId: id.staff }]) {
    const card = await issueCard(sdb(), S, id.admin, h, "2026-03-01");
    if (!card.ok) throw new Error(card.error);
  }
  await replaceLostCard(sdb(), S, id.admin, { studentId: id.s2 }, "2026-03-10"); // 0002 lost → 0004

  // s1: copy 1 back 3 days late (billed ৳6); copy 4 out, late; copy 2 out, not yet due
  const first = await lend({ studentId: id.s1 }, "1", "2026-03-01");
  await returnBook(sdb(), S, id.admin, first, "2026-03-18");
  await lend({ studentId: id.s1 }, "4", "2026-04-01");
  await lend({ studentId: id.s1 }, "2", "2026-04-10");
  // staff: copy 5 back 2 days late (a ৳10 due); s2: copy 6 out, one day late today
  const staffLoan = await lend({ staffId: id.staff }, "5", "2026-03-01");
  await returnBook(sdb(), S, id.admin, staffLoan, "2026-04-02");
  await lend({ studentId: id.s2 }, "6", "2026-04-05");
  // s2's new card has since ended; copies 1 and 3 are lost
  await db.libraryCard.updateMany({ where: { schoolId: S, number: "LIB-2026-0004" }, data: { expiresOn: new Date("2026-04-01") } });
  for (const acc of ["1", "3"]) await updateCopy(sdb(), await copy(acc), { shelf: null, condition: "GOOD", status: "LOST", notes: null });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.libraryDue.deleteMany({ where });
  await db.bookLoan.deleteMany({ where });
  await db.libraryCard.updateMany({ where, data: { replacedById: null } });
  await db.libraryCard.deleteMany({ where });
  await db.bookCopy.deleteMany({ where });
  await db.book.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
});

describe("library reports (T16.7)", () => {
  it("books out, soonest due first; late ones with the fine so far", async () => {
    const out = await loansOut(sdb(), TODAY, true, false);
    expect(out.rows.map((r) => [r.accessionNo, r.dueOn, r.late, r.member])).toEqual([
      ["4", "2026-04-15", 5, "ছাত্র 1"],
      ["6", "2026-04-19", 1, "ছাত্র 2"],
      ["2", "2026-04-24", 0, "ছাত্র 1"],
    ]);
    expect(out.rows[0]).toMatchObject({ detail: `${code(1)} · সপ্তম — ক`, card: "LIB-2026-0001", staff: false });
    const late = await loansOut(sdb(), TODAY, false, true);
    expect(late.rows.map((r) => [r.accessionNo, r.fine, r.member])).toEqual([["4", "10.00", "S1"], ["6", "2.00", "S2"]]);
  });

  it("most read in a period, by book (all its copies), with the copies it has", async () => {
    const year = await mostRead(sdb(), "2026-01-01", TODAY);
    expect(year.rows.map((b) => [b.title, b.times, b.copies])).toEqual([["অপরাজিত", 3, 3], ["পথের পাঁচালী", 2, 3]]);
    expect((await mostRead(sdb(), "2026-04-06", TODAY)).rows.map((b) => [b.title, b.times])).toEqual([["পথের পাঁচালী", 1]]);
  });

  it("lost books, and who had each last", async () => {
    const r = await lostBooks(sdb(), true);
    expect(r.rows.map((x) => [x.accessionNo, x.lastWith]).sort()).toEqual([["1", `ছাত্র 1 · ${code(1)} · সপ্তম — ক`], ["3", ""]]);
  });

  it("members' cards: with an active card, expired, none; the staff", async () => {
    const names = async (cards: "all" | "has" | "none" | "expired", scope: Parameters<typeof memberCardsReport>[1]["scope"] = { all: true }) =>
      (await memberCardsReport(sdb(), { scope, cards }, TODAY, false)).rows.map((x) => [x.member, x.number, x.state]);
    expect(await names("all")).toEqual([["S1", "LIB-2026-0001", "ACTIVE"], ["S2", "LIB-2026-0004", "EXPIRED"], ["S3", null, null]]);
    expect(await names("has")).toEqual([["S1", "LIB-2026-0001", "ACTIVE"]]);
    expect(await names("expired")).toEqual([["S2", "LIB-2026-0004", "EXPIRED"]]);
    expect(await names("none", { sectionId: id.sec })).toEqual([["S3", null, null]]);
    expect(await names("all", { staff: true })).toEqual([["Librarian Too", "LIB-2026-0003", "ACTIVE"]]);
  });

  it("lost and replaced cards", async () => {
    expect((await lostCards(sdb(), false)).rows.map((c) => [c.number, c.status, c.replacedBy, c.member])).toEqual([["LIB-2026-0002", "LOST", "LIB-2026-0004", "S2"]]);
  });

  it("what is still owed: the student's library bill and the staff due, with the total", async () => {
    const r = await libraryOwed(sdb(), false);
    expect(r.rows.map((x) => [x.member, x.staff, x.left, x.on])).toEqual([["S1", false, "6.00", "2026-03-18"], ["Librarian Too", true, "10.00", expect.any(String)]]);
    expect(r.total).toBe("16.00");
  });
});
