import { afterAll, describe, expect, it } from "vitest";
import type { AdmissionSheetData } from "@/server/students/admission-sheet";
import { barcodeText, code128Svg } from "../barcode";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { admissionSheetHtml, type AdmissionSheetLabels } from "./admission-sheet";

const kinds = { COMPULSORY: "[COMPULSORY]", RELIGION: "[RELIGION]", OPTIONAL: "[OPTIONAL]", FOURTH: "[FOURTH]" };
const labels = new Proxy({}, { get: (_t, k) => (k === "kinds" ? kinds : `[${String(k)}]`) }) as AdmissionSheetLabels;
const parent = { nameEn: null, nid: null, occupation: null, dead: false };
const data = (over: Partial<AdmissionSheetData> = {}): AdmissionSheetData =>
  ({
    school: { nameBn: "ডেমো স্কুল", nameEn: "Demo", eiin: "123456", phone: null, address: "জামালপুর", logo: null, signature: null },
    photo: null,
    student: {
      id: 7, studentCode: "2026-0007", nameBn: "<b>রহিম</b>", nameEn: "RAHIM", status: "ACTIVE", photoUrl: null, dateOfBirth: "2012-03-15", admissionDate: "2026-01-05",
      gender: "MALE", religion: "ISLAM", bloodGroup: "B_POS", birthRegNo: null, presentAddress: "চরপাড়া, জামালপুর", permanentAddress: "চরপাড়া, জামালপুর", previousSchool: null,
      fatherName: "করিম", motherName: "সালমা", father: { ...parent, occupation: "কৃষক" }, mother: { ...parent, dead: true },
      leftAt: null, leftReason: null, leftKind: null, siblings: [], enrollments: [],
      guardians: [{ id: 1, relation: "FATHER", relationLabel: null, isPrimary: true, name: "করিম", phone: "01712345678", nid: null, occupation: "কৃষক" }],
    },
    enrollment: {
      id: 3, session: "2026", isCurrent: true, class: { nameBn: "নবম শ্রেণি", nameEn: "Class Nine" }, section: "ক", group: { nameBn: "বিজ্ঞান", nameEn: "Science" }, roll: 12, status: "ACTIVE",
      fourth: null, electives: [],
    },
    subjects: [
      { code: "101", nameBn: "বাংলা", nameEn: "Bangla", kind: "COMPULSORY" },
      { code: "111", nameBn: "ইসলাম শিক্ষা", nameEn: "Islam", kind: "RELIGION" },
      { code: "136", nameBn: "পদার্থবিজ্ঞান", nameEn: "Physics", kind: "OPTIONAL" },
      { code: "126", nameBn: "উচ্চতর গণিত", nameEn: "Higher Math", kind: "FOURTH" },
    ],
    ...over,
  }) as AdmissionSheetData;
const make = (d: AdmissionSheetData, fontCss = "") =>
  admissionSheetHtml({ data: d, labels, bn: true, fontCss, number: String, date: (ymd) => `date:${ymd}`, gender: (g) => `g:${g}`, religion: (r) => `r:${r}`, relation: (g) => `rel:${g.relation}` });

describe("admission form PDF", () => {
  it("the student code as a barcode beside it, when the caller made one", () => {
    const svg = code128Svg(barcodeText("2026-0101"), { heightMm: 10, maxWidthMm: 48 })!.svg;
    const out = admissionSheetHtml({ data: data(), labels, bn: true, fontCss: "", number: String, date: (ymd) => ymd, gender: String, religion: String, relation: (g) => g.relation, barcodeSvg: svg });
    expect(out).toContain('<div class="code"><svg');
    expect(make(data())).not.toContain('class="code"');
  });

  it("the class, group, every subject with its type, the parents and guardians; text is escaped", () => {
    const out = make(data());
    expect(out).toContain("2026-0007");
    expect(out).toContain("নবম শ্রেণি");
    expect(out).toContain("বিজ্ঞান");
    for (const s of ["বাংলা", "ইসলাম শিক্ষা", "পদার্থবিজ্ঞান", "উচ্চতর গণিত", "[FOURTH]", "[RELIGION]"]) expect(out).toContain(s);
    expect(out).toContain("01712345678"); // the father's mobile, from his guardian row
    expect(out).toContain("rel:FATHER");
    expect(out).toContain("&lt;b&gt;রহিম&lt;/b&gt;");
    expect(out).not.toContain("<b>রহিম");
    expect(out).toContain("[dead]"); // the mother
  });

  it("a class without subjects or a group says so", () => {
    const out = make(data({ subjects: [], enrollment: { ...data().enrollment!, group: null } }));
    expect(out).toContain("[noSubjects]");
    expect(out).not.toContain("বিজ্ঞান");
  });

});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("admission form PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("prints on one A4 page, even with 14 subjects and three guardians", async () => {
    const d = data();
    const many = data({
      subjects: Array.from({ length: 14 }, (_, i) => ({ code: String(101 + i), nameBn: `বিষয় নম্বর ${i}`, nameEn: `S${i}`, kind: "COMPULSORY" as const })),
      student: { ...d.student, guardians: [0, 1, 2].map((i) => ({ ...d.student.guardians[0], id: i, isPrimary: i === 0 })) },
    });
    for (const x of [d, many]) {
      const pdf = (await htmlToPdf(make(x, await pdfFontCss()), { credit: null })).toString("latin1");
      expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
    }
  }, 60_000);
});
