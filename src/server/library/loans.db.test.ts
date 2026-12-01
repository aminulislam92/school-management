// npm run test:db — lending (T16.5): the desk reads a card, a Student ID or a book; a book goes out
// only on a working card, to a member, within the limit, and a late book stops it (or warns);
// it comes back any time — a late one's fine on the student's bill or in the staff member's dues,
// or waived by an admin with a reason; accounts marks a staff due paid with the receipt number.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { LIBRARY_DEFAULTS } from "@/server/services/library";
import { parseBook, parseCopySpec } from "./book-schema";
import { createBook } from "./books";
import { issueCard, replaceLostCard } from "./cards";
import { libraryDues, markDuePaid, waiveDue } from "./dues";
import { lendBook, libraryCounts, memberDesk, readDeskCode, returnBook } from "./loans";
import { saveLibrarySettings } from "./settings";

const run = Date.now().toString(36);
let S: number;
let other: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const copy = async (acc: string) => (await db.bookCopy.findFirstOrThrow({ where: { schoolId: S, accessionNo: acc } })).id;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `ln-${run}`, nameBn: "ধার স্কুল", nameEn: "Loan School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `ln2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "সপ্তম", nameEn: "Seven", level: "SECONDARY", order: 10 } })).id;
  id.sec = (await db.section.create({ data: { schoolId: S, classId: id.cls, name: "ক" } })).id;
  id.admin = (await db.user.create({ data: { schoolId: S, email: `ln-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  for (const n of [1, 2]) {
    const s = await db.student.create({ data: { schoolId: S, studentCode: `ln-${run}-${n}`, nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2013-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
    await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.cls, sectionId: id.sec, roll: n } });
    id[`s${n}`] = s.id;
  }
  id.staff = (await db.staff.create({ data: { schoolId: S, nameEn: "Teacher", designation: "Teacher", phone: "01711777001" } })).id;
  await saveLibrarySettings(forSchool(S), S, id.admin, { ...LIBRARY_DEFAULTS, studentLimit: 2, finePerDay: "2.00", staffFinePerDay: "5.00", studentLoanDays: 14, staffLoanDays: 30 });
  const b = parseBook((k) => ({ title: "পথের পাঁচালী" })[k as "title"] ?? null);
  const c = parseCopySpec((k) => ({ accessions: "1-4" })[k as "accessions"] ?? null);
  if (!b.ok || !c.ok) throw new Error("setup");
  await createBook(forSchool(S), S, b.value, c.value);
  const card = await issueCard(forSchool(S), S, id.admin, { studentId: id.s1 }, "2026-03-01");
  if (!card.ok) throw new Error(card.error);
  id.card = card.id;
  await issueCard(forSchool(S), S, id.admin, { staffId: id.staff }, "2026-03-01");
}, 60_000);

afterAll(async () => {
  for (const s of [S, other]) {
    const where = { schoolId: s };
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
    await db.school.delete({ where: { id: s } });
  }
});

describe("the lending desk (T16.5)", () => {
  it("reads a card (any case), a Student ID, a book; nothing else; another school's nothing", async () => {
    expect(await readDeskCode(sdb(), "lib-2026-0001")).toEqual({ kind: "member", holder: { studentId: id.s1 }, scannedCard: { number: "LIB-2026-0001", status: "ACTIVE" } });
    expect(await readDeskCode(sdb(), `ln-${run}-2`)).toBeNull(); // not a Student ID shape: plain text, no copy
    expect(await readDeskCode(sdb(), "২")).toEqual({ kind: "copy", copyId: await copy("2"), status: "AVAILABLE" }); // Bangla digits
    expect(await readDeskCode(sdb(), "nothing")).toBeNull();
    expect(await readDeskCode(forSchool(other), "LIB-2026-0001")).toBeNull();
  });

  it("lend: on a working card, within the limit; a copy out can't go again; no card, no book", async () => {
    expect(await lendBook(sdb(), S, id.admin, { studentId: id.s1 }, await copy("1"), "2026-03-01")).toEqual({ ok: true, loanId: expect.any(Number), dueOn: "2026-03-15", warnings: [] });
    expect((await db.bookCopy.findUniqueOrThrow({ where: { id: await copy("1") } })).status).toBe("ON_LOAN");
    expect(await lendBook(sdb(), S, id.admin, { studentId: id.s2 }, await copy("1"), "2026-03-01")).toEqual({ ok: false, reasons: ["noCard", "notAvailable"] });
    expect(await lendBook(sdb(), S, id.admin, { studentId: id.s1 }, await copy("2"), "2026-03-02")).toMatchObject({ ok: true, dueOn: "2026-03-16" });
    expect(await lendBook(sdb(), S, id.admin, { studentId: id.s1 }, await copy("3"), "2026-03-02")).toEqual({ ok: false, reasons: ["limit"] });
    const desk = await memberDesk(sdb(), { studentId: id.s1 }, "2026-03-16");
    expect([desk.loans.map((l) => [l.copy.accessionNo, l.late]), desk.limit, desk.card?.state]).toEqual([[["1", 1], ["2", 0]], 2, "ACTIVE"]);
  });

  it("return: late → the fine on the student's bill; the copy back on the shelf; not twice", async () => {
    const loan = (await db.bookLoan.findFirstOrThrow({ where: { schoolId: S, copyId: await copy("1"), returnedOn: null } })).id;
    expect(await returnBook(sdb(), S, id.admin, loan, "2026-03-18")).toEqual({ ok: true, late: 3, fine: "6.00", charged: "billed" });
    expect(await returnBook(sdb(), S, id.admin, loan, "2026-03-18")).toEqual({ ok: false, error: "returned" });
    expect((await db.bookCopy.findUniqueOrThrow({ where: { id: await copy("1") } })).status).toBe("AVAILABLE");
    const bill = await db.invoice.findFirstOrThrow({ where: { schoolId: S }, select: { id: true, title: true, totalAmount: true } });
    expect([bill.title, bill.totalAmount.toFixed(2)]).toEqual(["দেরিতে বই ফেরতের জরিমানা — 1 (৩ দিন)", "6.00"]);
    expect((await db.bookLoan.findUniqueOrThrow({ where: { id: loan } })).fineInvoiceId).toBe(bill.id);
  });

  it("a late book stops a new loan, or only warns when the school says so", async () => {
    expect(await lendBook(sdb(), S, id.admin, { studentId: id.s1 }, await copy("3"), "2026-03-20")).toEqual({ ok: false, reasons: ["overdue"] });
    await saveLibrarySettings(sdb(), S, id.admin, { ...LIBRARY_DEFAULTS, studentLimit: 2, finePerDay: "2.00", staffFinePerDay: "5.00", overdueBlocks: false });
    expect(await lendBook(sdb(), S, id.admin, { studentId: id.s1 }, await copy("3"), "2026-03-20")).toMatchObject({ ok: true, warnings: ["overdue"] });
  });

  it("an expired or lost card still takes books back; an admin's waiver needs a reason and is logged", async () => {
    await replaceLostCard(sdb(), S, id.admin, { studentId: id.s1 }, "2026-03-21");
    expect((await readDeskCode(sdb(), "LIB-2026-0001"))).toMatchObject({ kind: "member", scannedCard: { status: "LOST" } });
    const loan = (await db.bookLoan.findFirstOrThrow({ where: { schoolId: S, copyId: await copy("2"), returnedOn: null } })).id;
    expect(await returnBook(sdb(), S, id.admin, loan, "2026-03-21", { reason: " " })).toEqual({ ok: false, error: "reason" });
    expect(await returnBook(sdb(), S, id.admin, loan, "2026-03-21", { reason: "অসুস্থ ছিল" })).toEqual({ ok: true, late: 5, fine: "10.00", charged: "waived" });
    expect((await db.bookLoan.findUniqueOrThrow({ where: { id: loan } })).waiveReason).toBe("অসুস্থ ছিল");
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "BookLoan", action: "WAIVE" } })).toBe(1);
    expect(await libraryCounts(sdb(), "2026-04-10")).toEqual({ out: 1, late: 1 }); // copy 3, due 3 Apr
  });

  it("staff: the fine in the library dues; accounts marks it paid with the receipt number, once; an admin waives another", async () => {
    expect(await lendBook(sdb(), S, id.admin, { staffId: id.staff }, await copy("4"), "2026-03-01")).toMatchObject({ ok: true, dueOn: "2026-03-31" });
    const loan = (await db.bookLoan.findFirstOrThrow({ where: { schoolId: S, copyId: await copy("4"), returnedOn: null } })).id;
    expect(await returnBook(sdb(), S, id.admin, loan, "2026-04-02")).toEqual({ ok: true, late: 2, fine: "10.00", charged: "due" });
    const { open } = await libraryDues(sdb());
    expect(open.map((d) => [d.kind, d.amount.toFixed(2), d.status])).toEqual([["FINE", "10.00", "DUE"]]);
    expect(await markDuePaid(sdb(), S, id.admin, open[0].id, " ")).toEqual({ ok: false, error: "receiptNo" });
    expect(await markDuePaid(sdb(), S, id.admin, open[0].id, "R-2026-00010")).toEqual({ ok: true });
    expect(await markDuePaid(sdb(), S, id.admin, open[0].id, "R-2026-00011")).toEqual({ ok: false, error: "settled" });
    expect(await waiveDue(sdb(), S, id.admin, open[0].id, "x")).toEqual({ ok: false, error: "settled" });
    expect(await markDuePaid(forSchool(other), other, id.admin, open[0].id, "R-1")).toEqual({ ok: false, error: "notFound" });
    const after = await libraryDues(sdb());
    expect([after.open.length, after.settled.map((d) => [d.status, d.receiptNo])]).toEqual([0, [["PAID", "R-2026-00010"]]]);
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "LibraryDue", action: "PAID" } })).toBe(1);
  });
});
