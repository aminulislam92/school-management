import { describe, expect, it } from "vitest";
import { BOOK_SAMPLE_CSV, expandAccessions, firstRepeat, largestNumber, normalizeIsbn, parseBook, parseBookCsv, parseCopySpec } from "./book-schema";

const book = (o: Record<string, string> = {}) => (k: string) => ({ title: "  পথের   পাঁচালী ", author: "বিভূতিভূষণ", year: "১৯২৯", isbn: "", language: "বাংলা", price: "২৫০", ...o })[k] ?? null;
const copies = (o: Record<string, string> = {}) => (k: string) => o[k] ?? null;

describe("books (T16.1)", () => {
  it("a book: trimmed, Bangla digits, the language in either tongue, price as Decimal text", () => {
    expect(parseBook(book())).toEqual({ ok: true, value: { title: "পথের পাঁচালী", author: "বিভূতিভূষণ", publisher: null, edition: null, year: 1929, isbn: null, language: "bn", category: null, price: "250.00", notes: null } });
    expect(parseBook(book({ title: " " }))).toEqual({ ok: false, error: "title" });
    expect(parseBook(book({ year: "29" }))).toEqual({ ok: false, error: "year" });
    expect(parseBook(book({ language: "French" }))).toEqual({ ok: false, error: "language" });
    expect(parseBook(book({ price: "-5" }))).toEqual({ ok: false, error: "price" });
    expect(parseBook(book({ isbn: "12345" }))).toEqual({ ok: false, error: "isbn" });
  });

  it("ISBN: dashes and spaces dropped; 13 digits, or 10 with an X at the end", () => {
    expect(normalizeIsbn("978-984-8815-40-7")).toBe("9789848815407");
    expect(normalizeIsbn("0-19-431566-x")).toBe("019431566X");
    expect(normalizeIsbn("৯৭৮৯৮৪৮৮১৫৪০৭")).toBe("9789848815407");
    expect(normalizeIsbn("97898488154")).toBeNull();
  });

  it("accession numbers: ranges of digits, single ones with letters; anything odd refused", () => {
    expect(expandAccessions("101-103; B-7, ২৩০")).toEqual(["101", "102", "103", "B-7", "230"]);
    expect(expandAccessions("105-101")).toBeNull();
    expect(expandAccessions("1-500")).toBeNull(); // more than 200 at once
    expect(expandAccessions("ক-১")).toBeNull(); // Bangla letters: not an accession number
    expect(firstRepeat(["1", "2", "1"])).toBe("1");
    expect(largestNumber(["B-7", "230", "99"])).toBe(230);
  });

  it("copies: a count, or the given numbers (their count wins); condition and source in either tongue", () => {
    expect(parseCopySpec(copies())).toEqual({ ok: true, value: { count: 1, accessions: null, shelf: null, condition: "GOOD", source: null, acquiredOn: null } });
    expect(parseCopySpec(copies({ count: "৩", shelf: "ক-১", condition: "নতুন", source: "দান", acquiredOn: "2026-01-15" }))).toEqual({ ok: true, value: { count: 3, accessions: null, shelf: "ক-১", condition: "NEW", source: "DONATION", acquiredOn: "2026-01-15" } });
    expect(parseCopySpec(copies({ accessions: "101-103" }))).toMatchObject({ ok: true, value: { count: 3, accessions: ["101", "102", "103"] } });
    expect(parseCopySpec(copies({ accessions: "101-103", count: "2" }))).toEqual({ ok: false, error: "count" });
    expect(parseCopySpec(copies({ accessions: "7, 7" }))).toEqual({ ok: false, error: "repeat" });
    expect(parseCopySpec(copies({ count: "0" }))).toEqual({ ok: false, error: "count" });
    expect(parseCopySpec(copies({ condition: "broken" }))).toEqual({ ok: false, error: "condition" });
    expect(parseCopySpec(copies({ acquiredOn: "2026-02-30" }))).toEqual({ ok: false, error: "acquiredOn" });
  });

  it("the CSV: Bangla or English headers; each line a book and its copies; the same accession number twice in the file refused", () => {
    const sample = parseBookCsv(BOOK_SAMPLE_CSV);
    if (!sample.ok) throw new Error(sample.error);
    expect(sample.lines.map((l) => [l.line, l.book?.title, l.copies?.count, l.errors])).toEqual([
      [2, "পথের পাঁচালী", 3, []],
      [3, "বাংলাদেশের ইতিহাস", 2, []],
      [4, "Oxford Advanced Learner's Dictionary", 1, []],
    ]);
    expect(sample.lines[1].book?.isbn).toBe("9789848815407");
    const bn = parseBookCsv("বইয়ের নাম,লেখক,কপি,অ্যাকসেশন\nগীতাঞ্জলি,রবীন্দ্রনাথ,,10-11\nসঞ্চিতা,নজরুল,1,11\n,,,\n");
    if (!bn.ok) throw new Error(bn.error);
    expect(bn.lines.map((l) => [l.line, l.copies?.count ?? null, l.errors])).toEqual([[2, 2, []], [3, null, ["dupAccession:11:2"]]]);
    expect(parseBookCsv("author\nx\n")).toEqual({ ok: false, error: "header", missing: ["title"] });
    expect(parseBookCsv("title\n")).toEqual({ ok: false, error: "empty" });
  });
});
