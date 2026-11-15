import { describe, expect, it } from "vitest";
import { excelMangled, parseCsv, readBloodGroup, readDate, readGender, readPhone, readRelation, readReligion, readSheet, splitList } from "./student-import";

describe("student list: the file", () => {
  it("CSV: BOM, quotes with commas and line breaks, ; as separator, CRLF", () => {
    expect(parseCsv('﻿a,b,c\r\n1,"x, y","say ""hi"""\r\n2,"two\nlines",\r\n')).toEqual([["a", "b", "c"], ["1", "x, y", 'say "hi"'], ["2", "two\nlines", ""]]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("columns by name in any order (Bangla or English, with or without *); blank lines skipped; Excel's row numbers", () => {
    const r = readSheet([
      [],
      ["রোল*", "Name (English)*", "শিক্ষার্থীর নাম (বাংলা)*", "Class", "শাখা", "জন্ম তারিখ", "লিঙ্গ", "ধর্ম", "পিতার নাম", "মাতার নাম", "অভিভাবকের মোবাইল", "মোবাইলটা কার", "unknown"],
      ["1", "Rakib", "রাকিব", "নবম", "ক", "15/03/2011", "ছেলে", "ইসলাম", "করিম", "রহিমা", "01712345678", "পিতা", "x"],
      ["", "", ""],
    ]);
    if (!r.ok) throw new Error(r.error);
    expect(r.rows).toEqual([{ line: 3, cells: expect.objectContaining({ roll: "1", nameEn: "Rakib", nameBn: "রাকিব", class: "নবম", phoneOf: "পিতা" }) }]);
    expect(readSheet([["রোল", "শাখা"], ["1", "ক"]])).toMatchObject({ ok: false, error: "noHeader", missing: expect.arrayContaining(["শিক্ষার্থীর নাম (বাংলা)", "মাতার নাম"]) });
    expect(readSheet([[""]])).toEqual({ ok: false, error: "empty" });
  });
});

describe("student list: one cell", () => {
  it("dates: day first, ISO, Bangla digits; a plain month/day turned round; nonsense refused", () => {
    expect(readDate("15/03/2011")).toBe("2011-03-15");
    expect(readDate("১৫-৩-২০১১")).toBe("2011-03-15");
    expect(readDate("2011-03-15")).toBe("2011-03-15");
    expect(readDate("3/15/2011")).toBe("2011-03-15"); // an English Excel
    expect(readDate("05/04/2011")).toBe("2011-04-05"); // day first when both could be
    expect(readDate("40198")).toBe("2010-01-20"); // Excel's day number
    expect(readDate("31/02/2011")).toBeNull();
    expect(readDate("15 March 2011")).toBeNull();
  });

  it("words in Bangla or English", () => {
    expect([readGender("ছেলে"), readGender("মেয়ে"), readGender("Female"), readGender("x")]).toEqual(["MALE", "FEMALE", "FEMALE", null]);
    expect([readReligion("মুসলিম"), readReligion("হিন্দু"), readReligion("খ্রিষ্টান"), readReligion("Christian")]).toEqual(["ISLAM", "HINDU", "CHRISTIAN", "CHRISTIAN"]);
    expect([readRelation("বাবা"), readRelation("মাতা"), readRelation("অন্য"), readRelation("চাচা")]).toEqual(["FATHER", "MOTHER", "OTHER", null]);
    expect([readBloodGroup("B+"), readBloodGroup("ab -"), readBloodGroup("O−"), readBloodGroup(""), readBloodGroup("C+")]).toEqual(["B_POS", "AB_NEG", "O_NEG", null, undefined]);
  });

  it("a mobile with its 0 dropped by Excel is put right; a number Excel shortened is caught", () => {
    expect(readPhone("1712345678")).toBe("01712345678");
    expect(readPhone("০১৭১২-৩৪৫৬৭৮")).toBe("01712345678");
    expect(readPhone("+8801712345678")).toBe("01712345678");
    expect(readPhone("12345")).toBeNull();
    expect(excelMangled("2.01101E+16")).toBe(true);
    expect(excelMangled("20110000000000123")).toBe(false);
    expect(splitList("126, 138; জীববিজ্ঞান")).toEqual(["126", "138", "জীববিজ্ঞান"]);
  });
});
