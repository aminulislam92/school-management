import { describe, expect, it } from "vitest";
import { parseStaffCsv, STAFF_SAMPLE_CSV, ymdFrom } from "./staff-import-schema";

describe("staff from a CSV", () => {
  it("reads the sample: dates either way, roles in Bangla, a class teacher also teaches", () => {
    const r = parseStaffCsv(STAFF_SAMPLE_CSV);
    expect(r.ok && r.lines.map((l) => [l.input?.phone, l.input?.joiningDate, l.loginRoles, l.errors])).toEqual([
      ["01711000001", "2015-01-10", ["TEACHER", "CLASS_TEACHER"], []],
      ["01711000002", "2018-03-01", ["TEACHER"], []],
      ["01711000003", null, ["OFFICE_STAFF"], []],
      ["01711000004", null, [], []],
    ]);
  });
  it("Bangla headers and digits; class teacher alone gets teacher too", () => {
    const r = parseStaffCsv("নাম (ইংরেজি),পদবি,মোবাইল,রোল,যোগদানের তারিখ\nRahim,শিক্ষক,০১৭১১০০০০০৯,শ্রেণি শিক্ষক,৫/১/২০২০\n");
    expect(r.ok && [r.lines[0].input?.phone, r.lines[0].loginRoles, r.lines[0].input?.joiningDate]).toEqual(["01711000009", ["TEACHER", "CLASS_TEACHER"], "2020-01-05"]);
  });
  it("the form's rules, no admin, duplicates in the file", () => {
    const r = parseStaffCsv("name_en,designation,phone,email,roles\nরহিম,Teacher,123,bad,admin\nRahim,Teacher,01711000001,a@b.co,teacher\nKarim,Teacher,01711000001,a@b.co,গুরু\n");
    expect(r.ok && r.lines.map((l) => l.errors)).toEqual([["nameEn", "phone", "email", "adminRole"], [], ["role", "dupPhone:3", "dupEmail:3"]]);
    expect(parseStaffCsv("name_en,phone\nA,01711000001\n")).toEqual({ ok: false, error: "header", missing: ["designation"] });
  });
  it("dates", () => {
    expect([ymdFrom("2015-01-10"), ymdFrom("10/1/2015"), ymdFrom("১০-০১-২০১৫"), ymdFrom("")]).toEqual(["2015-01-10", "2015-01-10", "2015-01-10", ""]);
  });
});
