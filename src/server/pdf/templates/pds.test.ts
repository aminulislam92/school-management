import { afterAll, describe, expect, it } from "vitest";
import type { PdsData } from "@/server/staff/pds";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { pdsHtml } from "./pds";

const data = (o: Partial<PdsData["p"]> = {}): PdsData => ({
  school: { nameBn: "ডেমো স্কুল", nameEn: "Demo School", eiin: "123456", phone: "01700000000", address: "ঢাকা", logo: null, signature: null },
  photo: null,
  summary: { age: 46, service: { years: 21, months: 8, days: 20 }, retirement: "2040-05-14", retirementByHand: false, left: { years: 13, months: 5, days: 23 }, retired: false },
  teaching: { classTeacher: [], subjects: [] },
  p: {
    id: 1, schoolId: 1, userId: null, nameBn: "রহিমা <খাতুন>", nameEn: "Rahima Khatun", designation: "সহকারী শিক্ষক", phone: "01711000101", email: null,
    joiningDate: "2010-01-01", qualification: null, indexNo: "123456", grade: "10", photoUrl: null, isActive: true, category: "TEACHER", onWebsite: true, sitePhoto: false, sitePhone: false, siteOrder: 0,
    fatherName: "আব্দুল করিম", motherName: null, dateOfBirth: "1980-05-14", gender: "FEMALE", religion: "ISLAM", bloodGroup: "B_POS", maritalStatus: "MARRIED", nid: "1234567890", tin: null,
    presentAddress: "মিরপুর, ঢাকা", permanentAddress: null, presentPlace: null, permanentPlace: null, emergencyName: null, emergencyRelation: null, emergencyPhone: null,
    employmentType: "PERMANENT", firstJoiningDate: "2005-03-01", retirementDate: null, mainSubjectId: 7, mpo: true, mpoDate: "2008-01-01", ntrcaRegNo: "90123456", ntrcaYear: 2006, ntrcaSubject: "গণিত",
    bankName: "সোনালী ব্যাংক", bankBranch: "মতিঝিল", bankRouting: "200273456", bankAccountName: "Rahima Khatun", bankAccountLast4: "5678", hasBankAccount: true,
    createdAt: new Date(), updatedAt: new Date(),
    mainSubject: { id: 7, nameBn: "গণিত", nameEn: "Mathematics" },
    educations: Array.from({ length: 6 }, (_, i) => ({ id: i + 1, schoolId: 1, staffId: 1, exam: ["SSC", "HSC", "স্নাতক (সম্মান)", "স্নাতকোত্তর", "B.Ed", "M.Ed"][i], institution: "ঢাকা বোর্ড", subject: "বিজ্ঞান", year: 1996 + i * 2, resultKind: (["DIVISION", "GPA", "CGPA", "CLASS", "OTHER", "GPA"] as const)[i], result: ["1", "5.00", "3.45", "1", "পাস", "4.50"][i], outOf: i === 2 ? 4 : null, order: 0, createdAt: new Date() })),
    trainings: [{ id: 1, schoolId: 1, staffId: 1, title: "বিষয়ভিত্তিক প্রশিক্ষণ", organizer: "নায়েম", fromDate: "2020-02-01", toDate: "2020-02-10", days: null, order: 0, createdAt: new Date() }],
    experiences: [],
    ...o,
  } as PdsData["p"],
});
const t = (key: string, v?: Record<string, string | number>) => `[${key}${v ? ` ${Object.values(v).join(",")}` : ""}]`;
const make = (d: PdsData, fontCss = "") => pdsHtml({ data: d, bn: true, fontCss, t, number: String, date: (ymd) => (ymd ? `d:${ymd}` : null), printed: "আজ" });

describe("PDS HTML", () => {
  it("every part, the results by kind, values escaped; the bank number only as its last 4", () => {
    const h = make(data());
    for (const part of ["personal", "job", "education", "training", "experience", "bank"]) expect(h).toContain(`[part.${part}]`);
    expect(h).toContain("রহিমা &lt;খাতুন&gt;");
    expect(h).toContain("[divisionN 1]");
    expect(h).toContain("CGPA 3.45 / 4");
    expect(h).toContain("••••5678");
    expect(h).toContain("[mpoSince d:2008-01-01]");
    expect(h).toContain("[span 21,8]");
    expect(h).not.toContain("0200012345678");
  });
  it("other staff: no main subject, MPO or NTRCA", () => {
    const h = make(data({ category: "STAFF" }));
    expect(h).not.toContain("[f.mainSubjectId]");
    expect(h).not.toContain("[f.ntrcaRegNo]");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("PDS PDF (real browser)", () => {
  // several test files close their browsers at once: give it time (and end it if it hangs)
  afterAll(() => closePdfBrowser(), 30_000);
  it("fits one or two A4 pages", async () => {
    const pdf = (await htmlToPdf(make(data(), await pdfFontCss()))).toString("latin1");
    const pages = pdf.match(/\/Type \/Page\b(?!s)/g)?.length ?? 0;
    expect(pages).toBeGreaterThanOrEqual(1);
    expect(pages).toBeLessThanOrEqual(2);
  }, 60_000);
});
