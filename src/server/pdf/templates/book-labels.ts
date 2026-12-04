// Book labels (T16.8) on A4 sticker sheets (label-layout.ts: 24 or 65 a sheet), to print at 100%
// with no margins. Each: the accession number large and as a barcode (the lending desk scans it),
// the title, the shelf and subject; the big label also the school's name. Empty places (skip) are
// left blank so a half-used sheet can go through the printer again.
import "server-only";
import type { BookLabelPrint } from "@/server/library/labels";
import { LABEL_LAYOUTS, type LabelLayout, labelSheets } from "@/server/library/label-layout";
import { html, trusted, type SafeHtml } from "../html";

export type BookLabelLabels = { shelf: string };
type Options = { data: BookLabelPrint; layout: LabelLayout; skip: number; labels: BookLabelLabels; bn: boolean; fontCss: string };
type Label = BookLabelPrint["labels"][number];

function css(layout: LabelLayout) {
  const l = LABEL_LAYOUTS[layout];
  const big = layout === "24";
  return `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; }
.sheet { width: 210mm; height: 297mm; padding: ${l.top}mm 0 0 ${l.left}mm; display: grid; grid-template-columns: repeat(${l.cols}, ${l.wMm}mm); grid-auto-rows: ${l.hMm}mm; column-gap: ${l.gapX}mm; row-gap: ${l.gapY}mm; align-content: start; }
.sheet + .sheet { break-before: page; }
.label { width: ${l.wMm}mm; height: ${l.hMm}mm; padding: ${big ? "2.2mm 3mm 1.6mm" : "1.2mm 1.6mm 0.8mm"}; display: flex; flex-direction: column; overflow: hidden; }
.school { font-size: 5.6pt; color: #555; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.top { display: flex; align-items: flex-start; gap: 1.5mm; }
.title { flex: 1; min-width: 0; font-weight: 600; font-size: ${big ? "7.8pt" : "5.6pt"}; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: ${big ? 2 : 1}; }
.acc { font-weight: 700; font-size: ${big ? "13pt" : "8.6pt"}; line-height: 1; white-space: nowrap; }
.meta { font-size: ${big ? "6.2pt" : "5pt"}; color: #333; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: ${big ? "0.6mm" : "0.2mm"}; }
.bar { margin-top: auto; line-height: 0; display: flex; justify-content: center; }
.bar svg { display: block; }
`;
}

function label(c: Label | null, o: Options): SafeHtml {
  if (!c) return html`<div class="label empty"></div>`;
  const big = o.layout === "24";
  const meta = [c.shelf ? `${o.labels.shelf}: ${c.shelf}` : null, c.category].filter(Boolean).join(" · ");
  return html`
<div class="label" data-copy="${c.accessionNo}">
  ${big ? html`<div class="school">${o.bn ? o.data.school.nameBn : o.data.school.nameEn}</div>` : null}
  <div class="top"><div class="title">${c.title}</div><div class="acc">${c.accessionNo}</div></div>
  ${meta ? html`<div class="meta">${meta}</div>` : null}
  <div class="bar">${c.barcodeSvg ? trusted(c.barcodeSvg) : null}</div>
</div>`;
}

export function bookLabelsHtml(o: Options): string {
  const sheets = labelSheets(o.data.labels, o.layout, o.skip);
  return html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(css(o.layout))}</style></head>
<body>${sheets.map((s) => html`<div class="sheet">${s.map((c) => label(c, o))}</div>`)}</body></html>`.value;
}
