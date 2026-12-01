// npm run test:db — the library's books and copies (T16.1): running accession numbers (moved past
// the school's own, skipping any already used), numbers unique in a school (another school may use
// the same), searching, a copy on loan can't be marked lost, the CSV (a known ISBN gets more copies).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { parseBook, parseBookCsv, parseCopySpec } from "./book-schema";
import { addCopies, createBook, getBook, importBooks, listBooks, planBookImport, updateCopy } from "./books";

const run = Date.now().toString(36);
let S: number;
let other: number;
const sdb = () => forSchool(S);
const book = (title: string, o: Record<string, string> = {}) => {
  const v: Record<string, string> = { title, author: "লেখক", ...o };
  const r = parseBook((k) => v[k] ?? null);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const spec = (o: Record<string, string> = {}) => {
  const r = parseCopySpec((k) => o[k] ?? null);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `lb-${run}`, nameBn: "লাইব্রেরি স্কুল", nameEn: "Library School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `lb2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
});

afterAll(async () => {
  for (const s of [S, other]) {
    await db.bookCopy.deleteMany({ where: { schoolId: s } });
    await db.book.deleteMany({ where: { schoolId: s } });
    await db.schoolCounter.deleteMany({ where: { schoolId: s } });
    await db.school.delete({ where: { id: s } });
  }
});

describe("books and copies (T16.1)", () => {
  let first = 0;

  it("running accession numbers; the school's own move the running number past them", async () => {
    const a = await createBook(sdb(), S, book("পথের পাঁচালী", { isbn: "978-984-8815-40-7", price: "250" }), spec({ count: "3", shelf: "ক-১" }));
    if (!a.ok) throw new Error(a.error);
    first = a.id;
    expect(a.accessions).toEqual(["1", "2", "3"]);
    const b = await createBook(sdb(), S, book("গীতাঞ্জলি"), spec({ accessions: "10-11" }));
    expect(b).toMatchObject({ ok: true, accessions: ["10", "11"] });
    expect(await addCopies(sdb(), S, first, spec())).toEqual({ ok: true, accessions: ["12"] });
    const copy = await db.bookCopy.findFirstOrThrow({ where: { schoolId: S, accessionNo: "1" } });
    expect([copy.shelf, copy.condition, copy.status]).toEqual(["ক-১", "GOOD", "AVAILABLE"]);
    expect((await db.book.findUniqueOrThrow({ where: { id: first } })).price?.toFixed(2)).toBe("250.00");
  });

  it("a number used once in the school is refused; another school may use it; the running number skips used ones", async () => {
    expect(await createBook(sdb(), S, book("x"), spec({ accessions: "11, 13" }))).toEqual({ ok: false, error: "taken:11" });
    expect(await addCopies(sdb(), S, first, spec({ accessions: "2" }))).toEqual({ ok: false, error: "taken:2" });
    expect(await createBook(forSchool(other), other, book("অন্য স্কুলের"), spec({ accessions: "1-2" }))).toMatchObject({ ok: true, accessions: ["1", "2"] });
    await db.schoolCounter.updateMany({ where: { schoolId: S, key: "accession" }, data: { value: 1 } }); // as if it lagged behind
    expect(await addCopies(sdb(), S, first, spec({ count: "2" }))).toEqual({ ok: true, accessions: ["4", "5"] }); // 2 and 3 are used
    expect(await addCopies(sdb(), S, 999_999, spec())).toEqual({ ok: false, error: "notFound" });
  });

  it("searching: title, author, ISBN or an accession number; copies on the shelf and in all", async () => {
    expect((await listBooks(sdb(), { q: "", page: 1 })).rows.map((r) => [r.title, r.available, r.copies])).toEqual([["গীতাঞ্জলি", 2, 2], ["পথের পাঁচালী", 6, 6]]);
    expect((await listBooks(sdb(), { q: "পাঁচালী", page: 1 })).total).toBe(1);
    expect((await listBooks(sdb(), { q: "9789848815407", page: 1 })).rows.map((r) => r.title)).toEqual(["পথের পাঁচালী"]);
    expect((await listBooks(sdb(), { q: "১১", page: 1 })).rows.map((r) => r.title)).toEqual(["গীতাঞ্জলি"]); // accession number, in Bangla digits
    expect((await listBooks(forSchool(other), { q: "", page: 1 })).rows.map((r) => r.title)).toEqual(["অন্য স্কুলের"]);
    expect(await getBook(forSchool(other), first)).toBeNull();
  });

  it("a copy by hand: withdrawn leaves the count; one on loan can't be marked lost", async () => {
    const c = await db.bookCopy.findFirstOrThrow({ where: { schoolId: S, accessionNo: "3" } });
    expect(await updateCopy(sdb(), c.id, { shelf: "খ-২", condition: "WORN", status: "WITHDRAWN", notes: "ছেঁড়া" })).toEqual({ ok: true });
    expect((await listBooks(sdb(), { q: "পাঁচালী", page: 1 })).rows[0]).toMatchObject({ available: 5, copies: 5 });
    const d = await db.bookCopy.findFirstOrThrow({ where: { schoolId: S, accessionNo: "4" } });
    await db.bookCopy.update({ where: { id: d.id }, data: { status: "ON_LOAN" } });
    expect(await updateCopy(sdb(), d.id, { shelf: null, condition: "GOOD", status: "LOST", notes: null })).toEqual({ ok: false, error: "onLoan" });
    expect(await updateCopy(sdb(), d.id, { shelf: "গ-৩", condition: "GOOD", status: "AVAILABLE", notes: null })).toEqual({ ok: true });
    expect((await db.bookCopy.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("ON_LOAN"); // the shelf changed, not the loan
    expect(await updateCopy(forSchool(other), d.id, { shelf: null, condition: "GOOD", status: "LOST", notes: null })).toEqual({ ok: false, error: "notFound" });
  });

  it("the CSV: a known ISBN gets more copies, a used number is a mistake, the rest are new books", async () => {
    const csv = "title,isbn,copies,accession\nপথের পাঁচালী,9789848815407,2,\nনতুন বই,,1,10\nসঞ্চিতা,,2,\n";
    const parsed = parseBookCsv(csv);
    if (!parsed.ok) throw new Error(parsed.error);
    expect((await planBookImport(sdb(), parsed.lines)).map((l) => [l.line, l.status, l.errors])).toEqual([[2, "more", []], [3, "error", ["taken:10"]], [4, "new", []]]);
    const r = await importBooks(sdb(), S, parsed.lines);
    expect([r.books, r.copies]).toEqual([1, 4]);
    expect((await getBook(sdb(), first))?.copies.length).toBe(8);
    expect((await listBooks(sdb(), { q: "সঞ্চিতা", page: 1 })).rows[0]).toMatchObject({ copies: 2, available: 2 });
  });
});
