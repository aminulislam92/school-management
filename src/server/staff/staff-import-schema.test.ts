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
  it("the profile's columns (T11.6): words in either language, the form's rules, the dates against each other", () => {
    const r = parseStaffCsv(STAFF_SAMPLE_CSV, "2026-11-21");
    expect(r.ok && r.lines[0].profile).toEqual({
      fatherName: "আব্দুল করিম", motherName: "সালমা বেগম", dateOfBirth: "1986-05-14", gender: "FEMALE", bloodGroup: "B_POS",
      employmentType: "PERMANENT", firstJoiningDate: "2012-01-10", mpo: true, mpoDate: "2016-07-01", ntrcaRegNo: "100212345", ntrcaYear: 2011,
    });
    expect(r.ok && r.lines[3].profile).toBeNull(); // nothing written
    const bad = parseStaffCsv(
      "name_en,designation,phone,joining_date,date_of_birth,gender,blood_group,first_joining_date,employment_type\n" +
        "Abul Kalam,Teacher,01711000001,2015-01-01,2015-01-01,man,C+,2016-01-01,চিরস্থায়ী\n" +
        "Babul Mia,Teacher,01711000002,2015-01-01,১৪/০৫/১৯৮৬,male,ab-,২০১০-০১-০১,part-time\n",
      "2026-11-21",
    );
    expect(bad.ok && bad.lines[0].errors).toEqual(["profile:gender.gender", "profile:bloodGroup.bloodGroup", "profile:employmentType.employmentType"]);
    expect(bad.ok && [bad.lines[0].input, bad.lines[0].profile]).toEqual([null, null]); // a wrong line adds nothing
    expect(bad.ok && bad.lines[1].profile).toMatchObject({ dateOfBirth: "1986-05-14", gender: "MALE", bloodGroup: "AB_NEG", employmentType: "PART_TIME", firstJoiningDate: "2010-01-01" });
    const dates = parseStaffCsv("name_en,designation,phone,joining_date,date_of_birth,first_joining_date\nAbul Kalam,Teacher,01711000001,2015-01-01,2015-01-01,2016-01-01\n", "2026-11-21");
    expect(dates.ok && dates.lines[0].errors).toEqual(["profile:dateOfBirth.tooYoung", "profile:firstJoiningDate.afterJoining"]);
  });
  it("dates", () => {
    expect([ymdFrom("2015-01-10"), ymdFrom("10/1/2015"), ymdFrom("১০-০১-২০১৫"), ymdFrom("")]).toEqual(["2015-01-10", "2015-01-10", "2015-01-10", ""]);
  });
});
