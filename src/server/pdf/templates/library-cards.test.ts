import { afterAll, describe, expect, it } from "vitest";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { code128Svg, qrSvg } from "../barcode";
import type { LibraryCardPrint } from "@/server/library/card-print";
import { type LibraryCardLabels, libraryCardsHtml } from "./library-cards";

const labels: LibraryCardLabels = {
  title: "[title]", cardNo: "[cardNo]", validUntil: "[valid]", studentId: "[id]", classLine: (c, s, r) => `[${c}/${s}/${r}]`, staff: "[staff]", newCopy: "[newCopy]", reprint: "[reprint]", eiin: "EIIN",
};
type Card = LibraryCardPrint["cards"][number];
const card = (n: number, o: Partial<Card> = {}): Card => {
  const number = `LIB-2026-${String(n).padStart(4, "0")}`;
  return {
    id: n, number, expiresOn: "2026-12-31", replacement: false, reprint: false, kind: "student", nameBn: n === 1 ? "<b>রহিম</b>" : `ছাত্র ${n}`, nameEn: `S${n}`,
    code: `2026-${n}`, className: { bn: "ষষ্ঠ", en: "Six" }, section: "ক", roll: n, order: [9, "ক", n] as const, designation: null, photo: null,
    barcodeSvg: code128Svg(number, { heightMm: 6.5, maxWidthMm: 44 })?.svg ?? null, qrSvg: qrSvg(number), ...o,
  };
};
const make = (cards: Card[], fontCss = "") =>
  libraryCardsHtml({ data: { school: { nameBn: "ডেমো স্কুল", nameEn: "Demo", eiin: "1", address: "ঢাকা", logo: null }, cards }, labels, bn: true, fontCss, formatDate: (d) => `d:${d}`, formatNumber: String });

describe("library card HTML (T16.4)", () => {
  it("ten a page; the number, the end, barcode and QR; text escaped", () => {
    const h = make(Array.from({ length: 11 }, (_, i) => card(i + 1)));
    expect(h.match(/class="sheet"/g)).toHaveLength(2);
    expect(h.match(/data-card=/g)).toHaveLength(11);
    expect(h).toContain("LIB-2026-0001");
    expect(h).toContain("d:2026-12-31");
    expect(h).toContain("[ষষ্ঠ/ক/1]");
    expect(h).toContain("&lt;b&gt;রহিম&lt;/b&gt;");
    expect(h.match(/<svg/g)?.length).toBe(22); // a barcode and a QR each
  });
  it("staff show the designation; a replacement says new copy, a reprint says so", () => {
    const h = make([card(1, { replacement: true }), card(2, { reprint: true }), card(3, { kind: "staff", designation: "সহকারী শিক্ষক", code: null, className: null })]);
    expect(h).toContain("[newCopy]");
    expect(h).toContain("[reprint]");
    expect(h).toContain("সহকারী শিক্ষক");
    expect(h).toContain("[staff]");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("library card PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("eleven cards: two A4 pages", async () => {
    const pdf = (await htmlToPdf(make(Array.from({ length: 11 }, (_, i) => card(i + 1)), await pdfFontCss()))).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(2);
  }, 60_000);
});
