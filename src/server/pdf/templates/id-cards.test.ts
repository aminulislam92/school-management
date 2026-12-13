import { afterAll, describe, expect, it } from "vitest";
import type { IdCardData } from "@/server/students/id-cards";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { idCardsHtml, type IdCardLabels } from "./id-cards";

const card = (roll: number): IdCardData["cards"][number] => ({
  studentCode: `2026-${String(roll).padStart(4, "0")}`, nameBn: roll === 1 ? "<b>রহিম</b>" : `ছাত্র ${roll}`, nameEn: `S${roll}`,
  class: { nameBn: "ষষ্ঠ শ্রেণি", nameEn: "Class Six" }, section: "ক", group: null, roll, session: "2026", validUntil: "2026-12-31",
  bloodGroup: "B+", dateOfBirth: "2014-03-05", address: roll === 1 ? "গ্রাম: চরপাড়া, জামালপুর সদর" : null,
  guardian: roll === 2 ? null : { name: "আব্দুল করিম", phone: "01711000001", relation: "FATHER", relationLabel: null }, photo: null, qrSvg: "<svg id=\"qr\"></svg>", barcodeSvg: roll === 3 ? null : `<svg id="bar-${roll}"></svg>`,
});
const data = (cards: IdCardData["cards"]): IdCardData => ({
  school: { code: "demo", nameBn: "ডেমো স্কুল", nameEn: "Demo School", eiin: "123456", phone: "01700000000", addressLine: null, upazila: null, district: "জামালপুর", logoUrl: null, signatureUrl: null, customDomain: null, logo: null, signature: null, website: "demo.example.com", address: "জামালপুর" },
  cards,
});
const labels = new Proxy({}, {
  get: (_t, k) => (k === "untilClass" ? (c: string) => `[until ${c}]` : k === "relations" ? { FATHER: "[father]", MOTHER: "[mother]", OTHER: "[other]" } : `[${String(k)}]`),
}) as IdCardLabels;
const make = (d: IdCardData, fontCss = "", credit: string | null = "Software developed by diverceit.com") =>
  idCardsHtml({ data: d, labels, bn: true, fontCss, formatDate: (ymd) => `date:${ymd}`, formatNumber: String, credit });

describe("ID card HTML", () => {
  it("front: valid till the class, no mobile; back: birth date, guardian, mobile, address, session, where to return it", () => {
    const h = make(data([card(1)]));
    const [front, back] = h.split('class="card back"');
    expect(front).toContain("[validUntil]: [until ষষ্ঠ শ্রেণি] (date:2026-12-31)");
    expect(front).not.toContain("01711000001");
    for (const s of ["[info]", "[dateOfBirth]</td><td>: date:2014-03-05", "আব্দুল করিম ([father])", "[mobile]</td><td>: 01711000001", "চরপাড়া", "[session]</td><td>: 2026", "[ifFound]", "ডেমো স্কুল", "[phone]: 01700000000", "demo.example.com"]) {
      expect(back).toContain(s);
    }
    expect(h).toContain("&lt;b&gt;রহিম&lt;/b&gt;");
  });

  it("barcode on the front, QR on the back; website under the phone, the credit in the bottom border", () => {
    const [front, back] = make(data([card(1)])).split('class="card back"');
    expect(front).toContain('<svg id="bar-1">');
    expect(front).not.toContain('id="qr"');
    expect(back).toContain('<div class="qr"><svg id="qr">');
    expect(back).toMatch(/\[phone\]: 01700000000<\/div>\s*<div class="web">demo\.example\.com<\/div>/);
    expect(back).toMatch(/<div class="credit">Software developed by diverceit\.com<\/div>/);
    expect(make(data([card(1)]), "", null)).toContain('<div class="credit"></div>');
    expect(make(data([card(3)]))).toContain('<div class="barcode"></div>'); // no barcode for this code: nothing drawn
  });

  it("each card's front right above its own back; 5 cards per page", () => {
    const h = make(data(Array.from({ length: 6 }, (_, i) => card(i + 1))));
    expect(h.match(/class="sheet"/g)).toHaveLength(2);
    const pairs = h.split('class="pair"').slice(1);
    expect(pairs).toHaveLength(6);
    expect(pairs[0]).toMatch(/class="card front"[\s\S]*2026-0001[\s\S]*class="card back"/);
    expect(pairs[0]).not.toContain("2026-0002");
    // a card without a guardian leaves those lines out
    expect(make(data([card(2)]))).not.toContain("[mobile]");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("ID card PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("11 cards: three A4 landscape pages", async () => {
    const pdf = (await htmlToPdf(make(data(Array.from({ length: 11 }, (_, i) => card(i + 1))), await pdfFontCss()), { landscape: true })).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(3);
    expect(pdf).toMatch(/\/MediaBox \[0 0 84[12][.\d]* 59[45]/); // 297 × 210 mm
  }, 60_000);
});

describe("ID cards for a PVC card printer", () => {
  it("one face per page, front then back; no cutting sheets; the card-sized page", () => {
    const h = idCardsHtml({ data: data([card(1), card(2)]), labels, bn: true, fontCss: "", formatDate: String, formatNumber: String, credit: null, layout: "pvc" });
    expect(h).not.toContain('class="sheet"');
    expect(h).toContain("size: 54mm 85.6mm");
    const faces = [...h.matchAll(/class="card (front|back)"/g)].map((m) => m[1]);
    expect(faces).toEqual(["front", "back", "front", "back"]); // duplex: each card's back right after its front
  });
});

describe.skipIf(!hasChrome)("ID card PDF for a PVC printer (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("3 cards: six pages, each 54 × 85.6 mm", async () => {
    const pdf = (await htmlToPdf(idCardsHtml({ data: data([card(1), card(2), card(3)]), labels, bn: true, fontCss: await pdfFontCss(), formatDate: String, formatNumber: String, credit: null, layout: "pvc" }))).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(6);
    expect(pdf).toMatch(/\/MediaBox \[0 0 15[23][.\d]* 24[23]/); // 54 × 85.6 mm = 153.1 × 242.6 pt
  }, 60_000);
});
