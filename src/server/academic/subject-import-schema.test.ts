import { describe, expect, it } from "vitest";
import { codesOf, parseSubjectCsv, SAMPLE_CSV } from "./subject-import-schema";

describe("subjects from CSV", () => {
  it("the sample file is all good: two-paper, single and religion subjects; 109 in two stages", () => {
    const r = parseSubjectCsv(SAMPLE_CSV);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines.map((l) => [l.line, l.errors, l.input?.kind])).toEqual([[2, [], "TWO_PAPER"], [3, [], "TWO_PAPER"], [4, [], "SINGLE"], [5, [], "SINGLE"], [6, [], "SINGLE"], [7, [], "TWO_PAPER"]]);
    expect(r.lines[3].input).toEqual({ kind: "SINGLE", nameBn: "ইসলাম ও নৈতিক শিক্ষা", nameEn: "Islam and Moral Education", code: "111", religion: "ISLAM", stage: "SECONDARY" });
    expect(r.lines[5].input).toMatchObject({ code1: "109", code2: "110", stage: "HIGHER_SECONDARY" });
    expect(codesOf(r.lines[0].input!)).toEqual(["101", "102", "101+102"]);
  });
  it("Bangla headers in any order, Bangla digits, extra columns ignored", () => {
    const r = parseSubjectCsv("ইংরেজি নাম,মন্তব্য,কোড,বাংলা নাম\nMathematics,x,১০৯,গণিত\n");
    expect(r.ok && r.lines[0].input).toEqual({ kind: "SINGLE", nameBn: "গণিত", nameEn: "Mathematics", code: "109", religion: null, stage: "ALL" });
  });
  it("a header without the needed columns", () => {
    expect(parseSubjectCsv("code,name\n1,a")).toEqual({ ok: false, error: "header", missing: ["nameBn", "nameEn"] });
    expect(parseSubjectCsv("code,name_bn,name_en\n")).toEqual({ ok: false, error: "empty" });
    // the class subjects file given here by mistake
    expect(parseSubjectCsv("class,subject_code,group,type,written_full\nষষ্ঠ শ্রেণি,109,,,70\n")).toEqual({ ok: false, error: "classSubjectsFile" });
  });
  it("each line says what is wrong; a code twice in the file", () => {
    const r = parseSubjectCsv("code,name_bn,name_en,paper2_code,religion\n109,গণিত,Mathematics,,\n109,আবার,Again,,\n10 9,,X,,\n101,বাংলা,Bangla,101,\n150,বিজ্ঞান,Science,,জৈন\n101,বাংলা,Bangla,102,ইসলাম\n");
    expect(r.ok && r.lines.map((l) => l.errors)).toEqual([
      [], ["dupInFile:109:2"], ["name", "code"], ["sameCodes"], ["religion"], ["religionTwoPaper"],
    ]);
  });
  it("stages: Bangla or English words, empty = every class; a wrong word", () => {
    const r = parseSubjectCsv("code,name_bn,name_en,স্তর\n1,ক,A,প্রাক-প্রাথমিক\n2,খ,B,primary\n3,গ,C,উচ্চ মাধ্যমিক\n4,ঘ,D,\n5,ঙ,E,HIGHER_SECONDARY\n6,চ,F,কলেজ\n");
    expect(r.ok && r.lines.map((l) => l.input?.stage ?? l.errors)).toEqual(["PRE_PRIMARY", "PRIMARY", "HIGHER_SECONDARY", "ALL", "HIGHER_SECONDARY", ["stage"]]);
  });
  it("a code may repeat in another stage, never with ALL or in the same stage", () => {
    const r = parseSubjectCsv(
      "code,name_bn,name_en,paper2_code,stage\n109,গণিত,Mathematics,,মাধ্যমিক\n109,অর্থনীতি,Economics,110,উচ্চ মাধ্যমিক\n101,বাংলা,Bangla,,প্রাথমিক\n101,বাংলা,Bangla,102,মাধ্যমিক\n110,ভূগোল,Geography,,মাধ্যমিক\n109,আবার,Again,,\n101,বাংলা,Bangla,,প্রাথমিক\n",
    );
    expect(r.ok && r.lines.map((l) => l.errors)).toEqual([[], [], [], [], [], ["dupInFile:109:2"], ["dupInFile:101:4"]]);
  });
});
