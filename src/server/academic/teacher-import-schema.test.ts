import { describe, expect, it } from "vitest";
import { parseTeacherCsv, TEACHER_SAMPLE_CSV } from "./teacher-import-schema";

describe("teachers from a CSV", () => {
  it("reads the sample: class teacher words, mobile numbers, shift", () => {
    const r = parseTeacherCsv(TEACHER_SAMPLE_CSV);
    expect(r.ok && r.lines.map((l) => [l.line, l.classTeacher, l.code, l.phone, l.shift, l.errors])).toEqual([
      [2, true, "", "01711000001", null, []],
      [3, false, "101", "01711000001", null, []],
      [4, false, "109", "01711000002", null, []],
      [5, false, "109", "01711000002", "DAY", []],
    ]);
  });
  it("Bangla headers and digits, a name instead of a mobile, combined codes", () => {
    const r = parseTeacherCsv("শ্রেণি,শাখা,বিষয় কোড,শিক্ষক,ভার্সন\nষষ্ঠ,ক,১০১+১০২,রহিমা খাতুন,ইংলিশ\nষষ্ঠ,ক,Class Teacher,+৮৮০১৭১১-০০০০০১,\n");
    expect(r.ok && r.lines.map((l) => [l.code, l.classTeacher, l.phone, l.teacher, l.version])).toEqual([
      ["101+102", false, null, "রহিমা খাতুন", "ENGLISH"],
      ["", true, "01711000001", "+৮৮০১৭১১-০০০০০১", null],
    ]);
  });
  it("its own mistakes", () => {
    const r = parseTeacherCsv("class,section,subject_code,teacher,shift\n,ক,,,\nষষ্ঠ,ক,109,0171,রাত\n");
    expect(r.ok && r.lines.map((l) => l.errors)).toEqual([["class", "subject", "teacher"], ["shift"]]);
    expect(parseTeacherCsv("class,section,teacher\nষষ্ঠ,ক,x\n")).toEqual({ ok: false, error: "header", missing: ["subject"] });
    expect(parseTeacherCsv("class,section,subject,teacher\n")).toEqual({ ok: false, error: "empty" });
  });
});
