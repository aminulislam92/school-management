// npm run test:db — the library demo (T16.8) through the real rules, once only; and book labels:
// every copy not labelled yet, in accession order, then none.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { bookLabelsToPrint, markLabelled } from "@/server/library/labels";
import { fillLibraryDemo } from "./library-demo";

const run = Date.now().toString(36);
const TODAY = "2026-06-15";
let S: number;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `ld-${run}`, nameBn: "লাইব্রেরি ডেমো", nameEn: "Library Demo", levels: [] } })).id;
  await db.user.create({ data: { schoolId: S, email: `ld-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } });
  const session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const cls = (await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } })).id;
  for (const name of ["ক", "খ"]) {
    const sec = (await db.section.create({ data: { schoolId: S, classId: cls, name } })).id;
    for (const n of [1, 2, 3]) {
      const s = await db.student.create({ data: { schoolId: S, studentCode: `ld-${run}-${name === "ক" ? 1 : 2}${n}`, nameBn: `ছাত্র ${name}${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "FEMALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
      await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: session, classId: cls, sectionId: sec, roll: n } });
    }
  }
  for (const n of [1, 2]) await db.staff.create({ data: { schoolId: S, nameEn: `Teacher ${n}`, designation: "Teacher", phone: `0171177710${n}` } });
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

describe("the library demo (T16.8)", () => {
  it("books, cards, six weeks of loans (two late returns, two still out and late), a lost card and book; once only", async () => {
    expect(await fillLibraryDemo(S, TODAY)).toEqual({ books: 20, copies: 63, cards: 8, loans: 22, returned: 14, late: 2 });
    const where = { schoolId: S };
    expect(await db.bookLoan.count({ where: { ...where, returnedOn: null, dueOn: { lt: new Date(`${TODAY}T00:00:00Z`) } } })).toBe(2);
    expect(await db.invoice.count({ where })).toBe(2); // the two late returns' fines (৳1 a day)
    expect(await db.libraryCard.count({ where: { ...where, status: "LOST" } })).toBe(1);
    expect(await db.bookCopy.count({ where: { ...where, status: "LOST" } })).toBe(1);
    expect(await fillLibraryDemo(S, TODAY)).toEqual({ books: 0, copies: 0, cards: 0, loans: 0, returned: 0, late: 0 });
  }, 120_000);

  it("labels: every unlabelled copy in accession order, with a barcode; printed → none left", async () => {
    const sdb = forSchool(S);
    const req = { which: { all: true as const }, onlyNew: true, layout: "24" as const, skip: 0 };
    const first = await bookLabelsToPrint(sdb, req);
    expect(first.labels).toHaveLength(63);
    expect(first.labels.slice(0, 3).map((l) => l.accessionNo)).toEqual(["1", "2", "3"]);
    expect(first.labels[9].accessionNo).toBe("10"); // 10 after 9, not after 1
    expect(first.labels.every((l) => l.barcodeSvg?.startsWith("<svg"))).toBe(true);
    await markLabelled(sdb, first.labels.map((l) => l.id));
    expect((await bookLabelsToPrint(sdb, req)).labels).toHaveLength(0);
    const book = await db.book.findFirstOrThrow({ where: { schoolId: S, title: "পথের পাঁচালী" }, select: { id: true } });
    expect((await bookLabelsToPrint(sdb, { ...req, which: { bookId: book.id }, onlyNew: false })).labels.map((l) => l.accessionNo)).toEqual(["1", "2", "3", "4"]);
  });
});
