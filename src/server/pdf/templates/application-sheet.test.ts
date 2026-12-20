import { afterAll, describe, expect, it } from "vitest";
import type { ApplicationSheetData } from "@/server/admission/application-sheet";
import { applicationBarcodeText } from "@/server/admission/admission-schema";
import { code128Svg } from "../barcode";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { applicationSheetHtml, type ApplicationSheetLabels } from "./application-sheet";

const labels = new Proxy({}, { get: (_t, k) => `[${String(k)}]` }) as ApplicationSheetLabels;
const data = (over: Partial<ApplicationSheetData["a"]> = {}): ApplicationSheetData =>
  ({
    school: { nameBn: "ডেমো স্কুল", nameEn: "Demo", eiin: "123456", phone: null, address: "জামালপুর", logo: null },
    photo: null,
    fee: { amount: "300.00", free: false, paid: null, waiting: null },
    a: {
      id: 1, appNo: "2027-0012", token: "x", status: "SUBMITTED", createdAt: new Date("2026-11-15T04:00:00Z"), nameBn: "<b>রহিম</b>", nameEn: "RAHIM", dateOfBirth: "2020-03-01",
      gender: "MALE", religion: "ISLAM", birthRegNo: "20201234567890123", prevSchool: null, prevClass: null, photoKey: null, examRoll: null,
      fatherName: "করিম", fatherNameEn: "KARIM", fatherPhone: null, fatherNid: "1234567890", fatherOccupation: "কৃষক", fatherDead: false,
      motherName: "সালমা", motherNameEn: "SALMA", motherPhone: "01812345678", motherNid: "9876543210", motherOccupation: "গৃহিণী", motherDead: false,
      guardianRelation: "FATHER", guardianName: null, guardianLabel: null, guardianNid: null, guardianOccupation: null, phone: "01712345678",
      address: "চরপাড়া, জামালপুর", permanentAddress: null, sscRoll: null, sscRegNo: null, sscBoard: null, sscYear: null, sscGpa: null, group: null,
      seat: { fee: "300", selection: "LOTTERY", class: { nameBn: "প্রথম শ্রেণি", nameEn: "Class One" } },
      circular: { title: "ভর্তি বিজ্ঞপ্তি ২০২৭", session: { name: "2027" } },
      payments: [],
      ...over,
    },
  }) as unknown as ApplicationSheetData;
const opts = (d: ApplicationSheetData, fontCss = "") => ({
  data: d, labels, bn: true, fontCss, number: String, date: (ymd: string) => `date:${ymd}`, when: () => "when", feeText: "[fee-text]",
  gender: (g: string) => `g:${g}`, religion: (r: string) => `r:${r}`, relation: (r: string) => `rel:${r}`, board: (b: string) => `board:${b}`,
});
const make = (d: ApplicationSheetData, fontCss = "") => applicationSheetHtml(opts(d, fontCss));

describe("application form PDF", () => {
  it("the number as a barcode beside it, when the caller made one", () => {
    const svg = code128Svg(applicationBarcodeText("2027-0012"), { heightMm: 10, maxWidthMm: 48 })!.svg;
    const out = applicationSheetHtml({ ...opts(data()), barcodeSvg: svg });
    expect(out).toContain('<div class="code"><svg');
    expect(make(data())).not.toContain('class="code"'); // none given: just the number
  });

  it("the number, the class, the child, both parents with English names, NID and work; text escaped", () => {
    const out = make(data());
    for (const s of ["2027-0012", "প্রথম শ্রেণি", "KARIM", "SALMA", "1234567890", "9876543210", "কৃষক", "গৃহিণী", "[fee-text]", "20201234567890123", "[same]"]) expect(out).toContain(s);
    // the father is the guardian: his mobile is the guardian's
    expect(out.match(/01712345678/g)).toHaveLength(2);
    expect(out).toContain("&lt;b&gt;রহিম&lt;/b&gt;");
    expect(out).not.toContain("[sscPart]");
  });

  it("T10.10 the elective and 4th subjects in the page's language; none, no rows", () => {
    const d = { ...data(), subjects: { bn: { main: "138 জীববিজ্ঞান", fourth: "134 কৃষিশিক্ষা" }, en: { main: "138 Biology", fourth: "134 Agriculture" } } } as ApplicationSheetData;
    const out = make(d);
    for (const s of ["[subjects]", "138 জীববিজ্ঞান", "[fourthSubject]", "134 কৃষিশিক্ষা"]) expect(out).toContain(s);
    expect(make(data()).includes("[subjects]")).toBe(false);
  });

  it("someone else as guardian: their name, who they are, NID and work; the SSC result for class 11", () => {
    const out = make(data({ guardianRelation: "OTHER", guardianName: "রফিক", guardianLabel: "চাচা", guardianNid: "5555555555", guardianOccupation: "প্রবাসী", sscRoll: "123456", sscRegNo: "1234567890", sscBoard: "DHAKA", sscYear: 2026, sscGpa: "5.00" }));
    for (const s of ["রফিক", "চাচা", "5555555555", "প্রবাসী", "[sscPart]", "board:DHAKA", "5.00"]) expect(out).toContain(s);
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("application form PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("prints on one A4 page, even for class 11 with someone else as guardian", async () => {
    const d = data({ guardianRelation: "OTHER", guardianName: "রফিক", guardianLabel: "চাচা", guardianNid: "5555555555", guardianOccupation: "প্রবাসী", sscRoll: "123456", sscRegNo: "1234567890", sscBoard: "DHAKA", sscYear: 2026, sscGpa: "5.00", permanentAddress: "অন্য ঠিকানা, ঢাকা" });
    const pdf = (await htmlToPdf(make(d, await pdfFontCss()), { credit: null })).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
  }, 60_000);
});
