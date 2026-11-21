import { afterAll, describe, expect, it } from "vitest";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { certificateHtml, type StaffCertificateData, type TcData } from "./certificate";

const tc = (o: Partial<TcData> = {}): TcData => ({
  studentCode: "2026-0007", nameBn: "রাকিব <হাসান>", nameEn: "Rakib Hasan", fatherName: "আব্দুল করিম", motherName: null, fatherNameEn: null, motherNameEn: null,
  dateOfBirth: "2012-03-05", admissionDate: "2020-01-02", leftOn: "2026-06-10", reason: "অন্য স্কুলে ভর্তি", conduct: null,
  class: { nameBn: "ষষ্ঠ", nameEn: "Six" }, section: "ক", roll: 7, group: null, session: "2026", duesCleared: true, ...o,
});
// the words: the key, and the values in order (so the test sees what went in)
const t = (key: string, v?: Record<string, string | number>) => (v ? `[${key}:${Object.values(v).join("|")}]` : `[${key}]`);
const make = (o: { data?: TcData; duplicate?: boolean; cancelled?: boolean; fontCss?: string } = {}) =>
  certificateHtml({
    kind: "TC", data: o.data ?? tc(), number: "TC/2026/0001", issuedAt: "2026-06-10",
    school: { nameBn: "ডেমো স্কুল", nameEn: "Demo School", eiin: "123456", phone: "01700000000", address: "জামালপুর", logo: null, signature: null },
    qrSvg: '<svg id="qr"></svg>', verifyUrl: "http://demo.example.com/verify/1-abc", duplicate: !!o.duplicate, cancelled: !!o.cancelled,
    bn: true, fontCss: o.fontCss ?? "", t, date: (ymd) => `d:${ymd}`, number_: String, gpa: (g) => `g:${g}`,
  });

describe("transfer certificate HTML (T13.3)", () => {
  it("the number, date, title, the details in bold (escaped), the facts, QR and signature", () => {
    const h = make();
    for (const s of ["TC/2026/0001", "d:2026-06-10", "[tc.title]", "<b>রাকিব &lt;হাসান&gt;</b>", "<b>আব্দুল করিম</b>", "<b>—</b>", "<b>d:2012-03-05</b>", "<b>ষষ্ঠ</b>", "<b>7</b>", "<b>অন্য স্কুলে ভর্তি</b>", "<b>[tc.conductDefault]</b>", "[tc.duesCleared]", "2026-0007", "Rakib Hasan", '<svg id="qr">', "http://demo.example.com/verify/1-abc", "[headTeacher]"]) {
      expect([s, h.includes(s)]).toEqual([s, true]);
    }
    expect(h.includes("[duplicateMark]") || h.includes("[cancelledMark]")).toBe(false);
  });

  it("owed money: no 'nothing owed' line; a written conduct is used", () => {
    const h = make({ data: tc({ duesCleared: false, conduct: "অত্যন্ত ভালো" }) });
    expect(h.includes("[tc.duesCleared]")).toBe(false);
    expect(h.includes("<b>অত্যন্ত ভালো</b>")).toBe(true);
  });

  it("a reprint says duplicate; a cancelled one says cancelled", () => {
    expect(make({ duplicate: true }).includes("[duplicateMark]")).toBe(true);
    const c = make({ duplicate: true, cancelled: true });
    expect([c.includes("[cancelledMark]"), c.includes("[duplicateMark]")]).toEqual([true, false]);
  });
});

describe("testimonial HTML (T13.4)", () => {
  it("the exam, board, year, group, GPA, roll and registration in bold; the facts table", () => {
    const h = certificateHtml({
      kind: "TESTIMONIAL",
      data: { studentCode: "2026-0007", nameBn: "রাকিব", nameEn: "Rakib", fatherName: "করিম", motherName: "সালমা", fatherNameEn: null, motherNameEn: null, dateOfBirth: "2009-03-05", exam: "SSC", year: 2025, board: "Dhaka", roll: "123456", regNo: "1912345678", session: "2022-23", group: "বিজ্ঞান", gpa: "5.00", conduct: null },
      number: "TM/2026/0001", issuedAt: "2026-06-10",
      school: { nameBn: "ডেমো স্কুল", nameEn: "Demo School", eiin: null, phone: null, address: "", logo: null, signature: null },
      qrSvg: "<svg></svg>", verifyUrl: "http://x/verify/1-a", duplicate: false, cancelled: false, bn: true, fontCss: "", t, date: (ymd) => `d:${ymd}`, number_: String, gpa: (g) => `g:${g}`,
    });
    for (const s of ["TM/2026/0001", "[testimonial.title]", "<b>রাকিব</b>", "<b>[exams.SSC]</b>", "<b>2025</b>", "<b>[boards.Dhaka]</b>", "<b>বিজ্ঞান</b>", "<b>g:5.00</b>", "<b>123456</b>", "<b>1912345678</b>", "<b>2022-23</b>", "<b>[tc.conductDefault]</b>"]) {
      expect([s, h.includes(s)]).toEqual([s, true]);
    }
  });
});

describe("studying and character certificates HTML (T13.5)", () => {
  const data = (o: { studying: boolean; purpose?: string | null }) => ({
    studentCode: "2026-0007", nameBn: "সাদিয়া", nameEn: "Sadia", fatherName: null, motherName: "রহিমা", fatherNameEn: null, motherNameEn: null, dateOfBirth: "2012-01-10", admissionDate: "2020-01-02",
    class: { nameBn: "সপ্তম", nameEn: "Seven" }, section: "খ", roll: 12, group: null, session: "2026", conduct: null, purpose: null, ...o,
  });
  const page = (kind: "STUDYING" | "CHARACTER", d: ReturnType<typeof data>) => certificateHtml({
    kind, data: d, number: "SC/2026/0001", issuedAt: "2026-06-10",
    school: { nameBn: "ডেমো স্কুল", nameEn: "Demo School", eiin: null, phone: null, address: "", logo: null, signature: null },
    qrSvg: "<svg></svg>", verifyUrl: "http://x/verify/1-a", duplicate: false, cancelled: false, bn: true, fontCss: "", t, date: (ymd) => `d:${ymd}`, number_: String, gpa: (g) => g,
  });
  it("studying: the class, section, roll, session and code in bold; the purpose when given", () => {
    const h = page("STUDYING", data({ studying: true, purpose: "উপবৃত্তি" }));
    for (const s of ["[studying.title]", "[studying.text:", "<b>সপ্তম</b>", "<b>খ</b>", "<b>12</b>", "<b>2026-0007</b>", "<b>উপবৃত্তি</b>"]) expect([s, h.includes(s)]).toEqual([s, true]);
    expect(page("STUDYING", data({ studying: true })).includes("[purpose:")).toBe(false);
  });
  it("character: 'is' while studying, 'was' for a former student", () => {
    expect(page("CHARACTER", data({ studying: true })).includes("[character.textNow:")).toBe(true);
    expect(page("CHARACTER", data({ studying: false })).includes("[character.textBefore:")).toBe(true);
  });
});

describe("staff experience and service certificates HTML (T13.6)", () => {
  const data = (o: Partial<StaffCertificateData> = {}): StaffCertificateData => ({
    nameBn: "মো. করিম <উদ্দিন>", nameEn: "Md. Karim Uddin", fatherName: "আব্দুল জব্বার", motherName: null, dateOfBirth: "1985-02-01",
    designation: "সহকারী শিক্ষক", teacher: true, employmentType: "PERMANENT", indexNo: "N123456", mainSubject: { nameBn: "গণিত", nameEn: "Mathematics" },
    joiningDate: "2015-01-01", until: null, working: true, years: 11, months: 5, purpose: null, conduct: null, ...o,
  });
  const make = (kind: "STAFF_EXPERIENCE" | "STAFF_SERVICE", d: StaffCertificateData) =>
    certificateHtml({
      kind, data: d, number: kind === "STAFF_SERVICE" ? "SRV/2026/0001" : "EXP/2026/0001", issuedAt: "2026-06-10",
      school: { nameBn: "ডেমো স্কুল", nameEn: "Demo School", eiin: null, phone: null, address: "", logo: null, signature: null },
      qrSvg: "<svg></svg>", verifyUrl: "http://x/verify/1-a", duplicate: false, cancelled: false, bn: true, fontCss: "", t, date: (ymd) => `d:${ymd}`, number_: String, gpa: String,
    });

  it("experience while working: the name (escaped), designation, type, joining day, length, subject, index", () => {
    const h = make("STAFF_EXPERIENCE", data());
    for (const s of ["EXP/2026/0001", "[staffExperience.title]", "[staffExperience.textNow:", "<b>মো. করিম &lt;উদ্দিন&gt;</b>", "<b>সহকারী শিক্ষক</b>", "<b>[employment.PERMANENT]</b>", "<b>d:2015-01-01</b>", "<b>[staff.length:11|5]</b>", "<b>গণিত</b>", "<b>N123456</b>", "<b>[staff.conductDefault]</b>", "Md. Karim Uddin", "[staff.wish]"]) {
      expect([s, h.includes(s)]).toEqual([s, true]);
    }
  });

  it("experience after leaving says 'worked' to the last day; no subject or index for others; the purpose", () => {
    const h = make("STAFF_EXPERIENCE", data({ working: false, until: "2025-12-31", mainSubject: null, indexNo: null, teacher: false, employmentType: null, purpose: "নতুন চাকরি" }));
    for (const s of ["[staffExperience.textBefore:", "<b>d:2025-12-31</b>", "<b>[employment.none]</b>", "<b>নতুন চাকরি</b>", "[staff.until]"]) {
      expect([s, h.includes(s)]).toEqual([s, true]);
    }
    expect([h.includes("[staff.subject:"), h.includes("[staff.index:")]).toEqual([false, false]);
  });

  it("service certificate: its own title and text", () => {
    const h = make("STAFF_SERVICE", data({ conduct: "প্রশংসনীয়" }));
    for (const s of ["SRV/2026/0001", "[staffService.title]", "[staffService.text:", "<b>প্রশংসনীয়</b>"]) {
      expect([s, h.includes(s)]).toEqual([s, true]);
    }
  });
});

describe("the school's own wording and letterhead (T13.7)", () => {
  it("its own sentence in the page's language, values in bold and escaped; the line under the name and the signer", () => {
    const h = certificateHtml({
      kind: "TC", data: tc(), number: "CLC/2026/0001", issuedAt: "2026-06-10",
      custom: { text: { bn: "প্রত্যয়ন <করা> হলো যে {name} ({father}) {left} তারিখে চলে গেছে।" } },
      school: { nameBn: "ডেমো স্কুল", nameEn: "Demo School", eiin: null, phone: null, address: "", logo: null, signature: null, note: "স্থাপিত: ১৯৬৮", signer: "অধ্যক্ষ" },
      qrSvg: "<svg></svg>", verifyUrl: "http://x/verify/1-a", duplicate: false, cancelled: false, bn: true, fontCss: "", t, date: (ymd) => `d:${ymd}`, number_: String, gpa: String,
    });
    for (const s of ["প্রত্যয়ন &lt;করা&gt; হলো যে <b>রাকিব &lt;হাসান&gt;</b> (<b>আব্দুল করিম</b>) <b>d:2026-06-10</b> তারিখে চলে গেছে।", '<div class="note">স্থাপিত: ১৯৬৮</div>', '<div class="line">অধ্যক্ষ</div>']) {
      expect([s, h.includes(s)]).toEqual([s, true]);
    }
    expect([h.includes("[tc.text"), h.includes("[headTeacher]")]).toEqual([false, false]);
  });

  it("no sentence for this language: the default wording", () => {
    const h = make();
    expect(h.includes("[tc.text:")).toBe(true);
    const en = certificateHtml({
      kind: "TC", data: tc(), number: "TC/2026/0001", issuedAt: "2026-06-10", custom: { text: { bn: "প্রত্যয়ন করা হলো যে {name} চলে গেছে।" } },
      school: { nameBn: "ডেমো", nameEn: "Demo", eiin: null, phone: null, address: "", logo: null, signature: null },
      qrSvg: "<svg></svg>", verifyUrl: "http://x", duplicate: false, cancelled: false, bn: false, fontCss: "", t, date: String, number_: String, gpa: String,
    });
    expect([en.includes("[tc.text:"), en.includes("প্রত্যয়ন")]).toEqual([true, false]);
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("transfer certificate PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("one A4 page", async () => {
    const pdf = (await htmlToPdf(make({ fontCss: await pdfFontCss() }))).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
  }, 60_000);
});
