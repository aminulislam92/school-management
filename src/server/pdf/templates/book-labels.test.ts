import { afterAll, describe, expect, it } from "vitest";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { code128Svg } from "../barcode";
import type { BookLabelPrint } from "@/server/library/labels";
import type { LabelLayout } from "@/server/library/label-layout";
import { bookLabelsHtml } from "./book-labels";

type Label = BookLabelPrint["labels"][number];
const label = (n: number, o: Partial<Label> = {}): Label => ({
  id: n, accessionNo: String(100 + n), title: n === 1 ? "<i>পথের পাঁচালী</i>" : `বই ${n}`, author: null, shelf: n % 2 ? "ক-২" : null, category: "উপন্যাস",
  barcodeSvg: code128Svg(String(100 + n), { heightMm: 9, maxWidthMm: 62 })?.svg ?? null, ...o,
});
const make = (n: number, layout: LabelLayout, skip = 0, fontCss = "") =>
  bookLabelsHtml({ data: { school: { nameBn: "ডেমো স্কুল", nameEn: "Demo School" }, labels: Array.from({ length: n }, (_, i) => label(i + 1)), more: false }, layout, skip, labels: { shelf: "[shelf]" }, bn: true, fontCss });

describe("book label HTML (T16.8)", () => {
  it("24 a sheet: the accession number, a barcode, the shelf and subject; text escaped; the school on big labels", () => {
    const h = make(25, "24");
    expect(h.match(/class="sheet"/g)).toHaveLength(2);
    expect(h.match(/data-copy=/g)).toHaveLength(25);
    expect(h).toContain(">101<");
    expect(h).toContain("[shelf]: ক-২ · উপন্যাস");
    expect(h).toContain("&lt;i&gt;পথের পাঁচালী&lt;/i&gt;");
    expect(h).toContain("ডেমো স্কুল");
    expect(h.match(/<svg/g)).toHaveLength(25);
  });
  it("skip leaves the first places empty; 65 a sheet without the school's name", () => {
    expect(make(56, "65", 10).match(/class="sheet"/g)).toHaveLength(2); // 10 empty + 56 = 66: a second sheet
    const h = make(55, "65", 10); // 10 empty + 55 = one full sheet
    expect(h.match(/class="sheet"/g)).toHaveLength(1);
    expect(h.match(/class="label empty"/g)).toHaveLength(10);
    expect(h).not.toContain("ডেমো স্কুল");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("book label PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("a full 24 sheet is one A4 page; 66 small ones two", async () => {
    const pages = async (n: number, layout: LabelLayout) => (await htmlToPdf(make(n, layout, 0, await pdfFontCss()))).toString("latin1").match(/\/Type \/Page\b(?!s)/g)?.length;
    expect(await pages(24, "24")).toBe(1);
    expect(await pages(66, "65")).toBe(2);
  }, 60_000);
});
