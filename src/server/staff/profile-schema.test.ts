import { describe, expect, it } from "vitest";
import { BankInput, checkResult, ContactInput, dateProblems, EducationInput, ExperienceInput, forCategory, JobInput, last4, maskedAccount, PersonalInput, rowInFuture, TrainingInput } from "./profile-schema";

const TODAY = "2026-11-21";

describe("personal", () => {
  it("Bangla digits, an empty form is fine, NID 10/13/17 and TIN 12 digits", () => {
    const r = PersonalInput.parse({ fatherName: "  আব্দুল  করিম ", motherName: "", dateOfBirth: "১৯৮০-০৫-১৪", gender: "MALE", religion: "ISLAM", bloodGroup: "", maritalStatus: "MARRIED", nid: "১২৩ ৪৫৬ ৭৮৯০", tin: "১২৩৪৫৬৭৮৯০১২" });
    expect(r).toEqual({ fatherName: "আব্দুল করিম", motherName: null, dateOfBirth: "1980-05-14", gender: "MALE", religion: "ISLAM", bloodGroup: null, maritalStatus: "MARRIED", nid: "1234567890", tin: "123456789012" });
    expect(PersonalInput.safeParse({ fatherName: "", motherName: "", dateOfBirth: "", gender: "", religion: "", bloodGroup: "", maritalStatus: "", nid: "12345", tin: "123" }).error?.issues.map((i) => i.message)).toEqual(["nid", "tin"]);
  });
  it("an emergency contact needs both a name and a number", () => {
    expect(ContactInput.parse({ emergencyName: "রহিমা", emergencyRelation: "স্ত্রী", emergencyPhone: "০১৭১১০০০০০১" })).toEqual({ emergencyName: "রহিমা", emergencyRelation: "স্ত্রী", emergencyPhone: "01711000001" });
    expect(ContactInput.safeParse({ emergencyName: "রহিমা", emergencyRelation: "", emergencyPhone: "" }).error?.issues[0]).toMatchObject({ path: ["emergencyPhone"], message: "emergencyBoth" });
    expect(ContactInput.safeParse({ emergencyName: "", emergencyRelation: "", emergencyPhone: "123" }).error?.issues[0].message).toBe("phone");
  });
});

describe("job", () => {
  const job = (o: Record<string, unknown> = {}) => JobInput.parse({ employmentType: "PERMANENT", firstJoiningDate: "2005-03-01", retirementDate: "", mainSubjectId: "৭", mpo: true, mpoDate: "2008-01-01", ntrcaRegNo: " ৯০১২৩৪৫৬ ", ntrcaYear: "২০০৬", ntrcaSubject: "গণিত", ...o });
  it("reads it; other staff keep none of the teachers' fields", () => {
    expect(job()).toMatchObject({ mainSubjectId: 7, mpo: true, ntrcaRegNo: "90123456", ntrcaYear: 2006 });
    expect(forCategory(job(), "STAFF")).toMatchObject({ mainSubjectId: null, mpo: false, mpoDate: null, ntrcaRegNo: null, ntrcaYear: null, ntrcaSubject: null, firstJoiningDate: "2005-03-01" });
    expect(JobInput.safeParse({ employmentType: "BOSS", firstJoiningDate: "", retirementDate: "", mainSubjectId: "", mpo: false, mpoDate: "", ntrcaRegNo: "x", ntrcaYear: "1990", ntrcaSubject: "" }).error?.issues.map((i) => i.message)).toEqual(["employmentType", "ntrcaRegNo", "year"]);
  });
  it("dates against each other and today", () => {
    const d = { dateOfBirth: "1980-05-14", firstJoiningDate: "2005-03-01", joiningDate: "2010-01-01", mpoDate: "2008-01-01", retirementDate: null, ntrcaYear: 2006 };
    expect(dateProblems(d, TODAY)).toEqual({});
    expect(dateProblems({ ...d, dateOfBirth: "2015-01-01" }, TODAY)).toMatchObject({ dateOfBirth: "tooYoung" });
    expect(dateProblems({ ...d, firstJoiningDate: "1990-01-01" }, TODAY)).toMatchObject({ firstJoiningDate: "beforeWorkAge" });
    expect(dateProblems({ ...d, firstJoiningDate: "2012-01-01" }, TODAY)).toMatchObject({ firstJoiningDate: "afterJoining" });
    expect(dateProblems({ ...d, mpoDate: "2004-01-01" }, TODAY)).toMatchObject({ mpoDate: "beforeFirstJob" });
    expect(dateProblems({ ...d, mpoDate: "2027-01-01" }, TODAY)).toMatchObject({ mpoDate: "future" });
    expect(dateProblems({ ...d, retirementDate: "2009-01-01" }, TODAY)).toMatchObject({ retirementDate: "beforeJoining" });
    expect(dateProblems({ ...d, ntrcaYear: 2027 }, TODAY)).toMatchObject({ ntrcaYear: "future" });
  });
});

describe("bank", () => {
  it("routing 9 digits, account 8–20; only the last 4 shown", () => {
    const b = BankInput.parse({ bankName: "সোনালী ব্যাংক", bankBranch: "মতিঝিল", bankRouting: "২০০ ২৭৩ ৪৫৬", bankAccountName: "Karim", bankAccountNo: "০২০০-০১২৩৪৫৬৭৮", clearAccount: false });
    expect([b.bankRouting, b.bankAccountNo, last4(b.bankAccountNo!), maskedAccount("5678")]).toEqual(["200273456", "0200012345678", "5678", "••••5678"]);
    expect(BankInput.safeParse({ bankName: "", bankBranch: "", bankRouting: "12", bankAccountName: "", bankAccountNo: "0200012345678" }).error?.issues.map((i) => [i.path[0], i.message])).toEqual([["bankRouting", "routing"], ["bankName", "required"]]);
    expect(BankInput.parse({ bankName: "", bankBranch: "", bankRouting: "", bankAccountName: "", bankAccountNo: "" }).bankAccountNo).toBeNull(); // empty keeps the saved one
  });
});

describe("rows", () => {
  it("results by kind", () => {
    expect(checkResult("GPA", "৫", null)).toEqual({ ok: true, result: "5.00", outOf: null });
    expect(checkResult("GPA", "5.5", null)).toEqual({ ok: false, error: "gpa" });
    expect(checkResult("CGPA", "3.45", 4)).toEqual({ ok: true, result: "3.45", outOf: 4 });
    expect(checkResult("CGPA", "4.2", 4)).toEqual({ ok: false, error: "cgpa" });
    expect(checkResult("CGPA", "3", null)).toEqual({ ok: false, error: "outOf" });
    expect(checkResult("DIVISION", "১", null)).toEqual({ ok: true, result: "1", outOf: null });
    expect(checkResult("CLASS", "4", null)).toEqual({ ok: false, error: "division" });
    expect(checkResult("OTHER", " পাস ", null)).toEqual({ ok: true, result: "পাস", outOf: null });
  });
  it("an exam passed", () => {
    expect(EducationInput.parse({ exam: "স্নাতক (সম্মান)", institution: "ঢাকা বিশ্ববিদ্যালয়", subject: "গণিত", year: "২০০২", resultKind: "CGPA", result: "3.45", outOf: "4" })).toEqual({ exam: "স্নাতক (সম্মান)", institution: "ঢাকা বিশ্ববিদ্যালয়", subject: "গণিত", year: 2002, resultKind: "CGPA", result: "3.45", outOf: 4 });
    expect(EducationInput.safeParse({ exam: "SSC", institution: "ঢাকা", subject: "", year: "1940", resultKind: "GPA", result: "4", outOf: "" }).error?.issues.map((i) => i.message)).toEqual(["year"]);
    expect(EducationInput.safeParse({ exam: "SSC", institution: "ঢাকা", subject: "", year: "1996", resultKind: "GPA", result: "6", outOf: "" }).error?.issues[0]).toMatchObject({ path: ["result"], message: "gpa" });
  });
  it("trainings and earlier jobs: the end not before the start, nothing in the future", () => {
    expect(TrainingInput.safeParse({ title: "বিষয়ভিত্তিক প্রশিক্ষণ", organizer: "", fromDate: "2020-02-10", toDate: "2020-02-01", days: "" }).error?.issues[0]).toMatchObject({ path: ["toDate"], message: "beforeFrom" });
    expect(TrainingInput.parse({ title: "ICT", organizer: "নায়েম", fromDate: "", toDate: "", days: "১২" })).toMatchObject({ days: 12, fromDate: null });
    expect(ExperienceInput.safeParse({ institution: "আলো স্কুল", designation: "সহকারী শিক্ষক", fromDate: "", toDate: "" }).error?.issues[0].message).toBe("date");
    expect(rowInFuture({ fromDate: "2027-01-01" }, TODAY)).toBe("fromDate");
    expect(rowInFuture({ fromDate: "2020-01-01", toDate: null }, TODAY)).toBeNull();
  });
});
