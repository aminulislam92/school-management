// Library cards (T16.4): the standard card size laid flat (CR80, 85.6 × 54 mm), one side. A4
// portrait: two across, five down — ten a page, with thin grey lines to cut along. Print at 100%.
// Front: the school, "Library card", the photo, name, class-section-roll (a student) or designation
// (staff), the card number, the end; the number as a barcode and a QR (the lending desk scans
// either). A card that took a lost one's place says "new copy"; a card printed before, "reprint".
import "server-only";
import type { LibraryCardPrint } from "@/server/library/card-print";
import { html, trusted, type SafeHtml } from "../html";

export type LibraryCardLabels = {
  title: string; cardNo: string; validUntil: string; studentId: string; classLine: (cls: string, section: string, roll: string) => string;
  staff: string; newCopy: string; reprint: string; eiin: string;
};

type Options = { data: LibraryCardPrint; labels: LibraryCardLabels; bn: boolean; fontCss: string; formatDate: (ymd: string) => string; formatNumber: (n: number) => string };
type Card = LibraryCardPrint["cards"][number];

const PER_PAGE = 10;

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { width: 210mm; height: 297mm; padding: 7.5mm 17.4mm 0; display: grid; grid-template-columns: 85.6mm 85.6mm; grid-auto-rows: 54mm; gap: 3mm 4mm; align-content: start; }
.sheet + .sheet { break-before: page; }
.card { width: 85.6mm; height: 54mm; border: 0.2mm solid #bbb; border-radius: 2.5mm; overflow: hidden; display: flex; flex-direction: column; background: #fff; }
.head { background: #065f46; color: #fff; padding: 1.2mm 2.2mm; display: flex; gap: 1.6mm; align-items: center; min-height: 10.5mm; }
.head img { width: 8mm; height: 8mm; object-fit: contain; background: #fff; border-radius: 1mm; padding: 0.3mm; flex: none; }
.head .school { font-weight: 700; font-size: 7.6pt; line-height: 1.15; }
.head .meta { font-size: 5pt; opacity: 0.9; line-height: 1.2; }
.head .tag { margin-left: auto; text-align: right; font-size: 6.6pt; font-weight: 600; line-height: 1.15; white-space: nowrap; }
.head .tag small { display: block; font-size: 5pt; font-weight: 400; background: #fbbf24; color: #111; border-radius: 0.8mm; padding: 0 0.8mm; margin-top: 0.3mm; }
.body { flex: 1; display: flex; gap: 2.4mm; padding: 1.8mm 2.2mm 0; }
.photo { width: 18mm; height: 24mm; border: 0.3mm solid #065f46; border-radius: 1mm; object-fit: cover; background: #f1f1f1; flex: none; }
.who { min-width: 0; flex: 1; }
.name { font-weight: 700; font-size: 8.8pt; line-height: 1.15; }
.name2 { font-size: 6pt; color: #444; line-height: 1.2; }
.line { font-size: 6.4pt; line-height: 1.3; margin-top: 0.6mm; }
.line b { font-weight: 600; }
.no { margin-top: 1mm; font-family: "Hind Siliguri", monospace; font-weight: 700; font-size: 9.6pt; color: #065f46; }
.qr { width: 14mm; height: 14mm; flex: none; align-self: flex-start; }
.qr svg { width: 100%; height: 100%; display: block; }
.foot { display: flex; align-items: flex-end; justify-content: space-between; padding: 0 2.2mm 1.2mm; gap: 2mm; }
.barcode { line-height: 0; }
.barcode svg { display: block; }
.valid { font-size: 6pt; text-align: right; line-height: 1.2; white-space: nowrap; }
.valid b { display: block; font-size: 7pt; color: #065f46; }
`;

function card(c: Card, o: Options): SafeHtml {
  const { labels: l, data, bn } = o;
  const name = bn ? c.nameBn || c.nameEn : c.nameEn;
  const other = bn ? (c.nameBn ? c.nameEn : null) : c.nameBn;
  return html`
<div class="card" data-card="${c.number}">
  <div class="head">
    ${data.school.logo ? html`<img src="${data.school.logo}" alt="">` : null}
    <div>
      <div class="school">${bn ? data.school.nameBn : data.school.nameEn}</div>
      <div class="meta">${[data.school.address, data.school.eiin ? `${l.eiin}: ${data.school.eiin}` : null].filter(Boolean).join(" · ")}</div>
    </div>
    <div class="tag">${l.title}${c.replacement ? html`<small>${l.newCopy}</small>` : c.reprint ? html`<small>${l.reprint}</small>` : null}</div>
  </div>
  <div class="body">
    ${c.photo ? html`<img class="photo" src="${c.photo}" alt="">` : html`<div class="photo"></div>`}
    <div class="who">
      <div class="name">${name}</div>
      ${other ? html`<div class="name2">${other}</div>` : null}
      ${c.kind === "student"
        ? html`<div class="line">${l.studentId}: <b>${c.code}</b></div>${c.className ? html`<div class="line">${l.classLine(bn ? c.className.bn : c.className.en, c.section ?? "", o.formatNumber(c.roll ?? 0))}</div>` : null}`
        : html`<div class="line"><b>${c.designation}</b></div><div class="line">${l.staff}</div>`}
      <div class="no">${c.number}</div>
    </div>
    <div class="qr">${trusted(c.qrSvg)}</div>
  </div>
  <div class="foot">
    <div class="barcode">${c.barcodeSvg ? trusted(c.barcodeSvg) : null}</div>
    <div class="valid">${l.validUntil}<b>${o.formatDate(c.expiresOn)}</b></div>
  </div>
</div>`;
}

export function libraryCardsHtml(o: Options): string {
  const pages: Card[][] = [];
  for (let i = 0; i < o.data.cards.length; i += PER_PAGE) pages.push(o.data.cards.slice(i, i + PER_PAGE));
  return html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${pages.map((p) => html`<div class="sheet">${p.map((c) => card(c, o))}</div>`)}</body></html>`.value;
}
