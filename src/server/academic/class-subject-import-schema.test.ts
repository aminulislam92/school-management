import { describe, expect, it } from "vitest";
import { CS_SAMPLE_CSV, looseName, parseClassSubjectCsv } from "./class-subject-import-schema";

describe("class subjects from CSV", () => {
  it("the sample: marks with 33% pass where empty, types in Bangla", () => {
    const r = parseClassSubjectCsv(CS_SAMPLE_CSV);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines.map((l) => [l.line, l.className, l.code, l.group, l.type, l.fourthOnly, l.errors])).toEqual([
      [2, "ষষ্ঠ শ্রেণি", "101", "", null, false, []],
      [3, "ষষ্ঠ শ্রেণি", "109", "", null, false, []],
      [4, "ষষ্ঠ শ্রেণি", "111", "", "RELIGION", false, []],
      [5, "নবম শ্রেণি", "136", "বিজ্ঞান", null, false, []],
      [6, "নবম শ্রেণি", "126", "বিজ্ঞান", "OPTIONAL", false, []],
      [7, "নবম শ্রেণি", "138", "বিজ্ঞান", "OPTIONAL", false, []],
      [8, "নবম শ্রেণি", "134", "", "OPTIONAL", true, []],
    ]);
    expect(r.lines[0].split).toEqual({ writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, practicalFull: 0, practicalPass: 0 });
  });
  it("Bangla headers and digits; given pass marks kept", () => {
    const r = parseClassSubjectCsv("শ্রেণি,বিষয় কোড,লিখিত পূর্ণমান,লিখিত পাস\nClass One,১০৯,১০০,৪০\n");
    expect(r.ok && [r.lines[0].code, r.lines[0].split]).toEqual(["109", { writtenFull: 100, writtenPass: 40, mcqFull: 0, mcqPass: 0, practicalFull: 0, practicalPass: 0 }]);
  });
  it("needs class, code and some full marks in the header", () => {
    expect(parseClassSubjectCsv("class,subject_code\nx,1")).toEqual({ ok: false, error: "header", missing: ["writtenFull"] });
    expect(parseClassSubjectCsv("subject_code,written_full\n1,100")).toEqual({ ok: false, error: "header", missing: ["class"] });
    // the subjects list given here by mistake
    expect(parseClassSubjectCsv("code,name_bn,name_en,paper2_code,religion,stage\n109,গণিত,Mathematics,,,মাধ্যমিক\n")).toEqual({ ok: false, error: "subjectsFile" });
  });
  it("each line's own mistakes", () => {
    const r = parseClassSubjectCsv("class,subject_code,type,written_full,written_pass,mcq_full\n,109,,100,,\nষষ্ঠ,,ঐচ্ছিকতা,0,,0\nষষ্ঠ,109,,250,,\nষষ্ঠ,109,,50,60,\n");
    expect(r.ok && r.lines.map((l) => l.errors)).toEqual([["class"], ["code", "type", "noMarks"], ["marks"], ["passAboveFull:written"]]);
  });
  it("type words: elective, or 4th only", () => {
    const r = parseClassSubjectCsv("class,subject_code,type,written_full\nনবম,126,elective,100\nনবম,134,4th,100\nনবম,135,শুধু ৪র্থ,100\nনবম,137,ঐচ্ছিক,100\n");
    expect(r.ok && r.lines.map((l) => [l.type, l.fourthOnly])).toEqual([["OPTIONAL", false], ["OPTIONAL", true], ["OPTIONAL", true], ["OPTIONAL", false]]);
  });
  it("class names match loosely", () => {
    expect(looseName("ষষ্ঠ শ্রেণি")).toBe(looseName("ষষ্ঠ"));
    expect(looseName("Class  Six")).toBe(looseName("six"));
  });
});
