import { afterAll, describe, expect, it } from "vitest";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { certificateHtml, type TcData } from "./certificate";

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
    bn: true, fontCss: o.fontCss ?? "", t, date: (ymd) => `d:${ymd}`, number_: String,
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
