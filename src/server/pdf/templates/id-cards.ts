// Student ID cards: the standard card size (CR80, 54 × 85.6 mm, portrait),
// 9 on an A4 page with thin grey lines to cut along. Print at 100% ("actual size").
import "server-only";
import type { IdCardData } from "@/server/students/id-cards";
import { html, trusted, type SafeHtml } from "../html";

export type IdCardLabels = {
  title: string;
  studentId: string;
  class: string;
  section: string;
  roll: string;
  group: string;
  blood: string;
  guardianPhone: string;
  session: string;
  validUntil: string;
  headTeacher: string;
  eiin: string;
};

type Options = {
  data: IdCardData;
  labels: IdCardLabels;
  bn: boolean;
  fontCss: string;
  formatDate: (ymd: string) => string;
  formatNumber: (n: number) => string;
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { width: 210mm; height: 297mm; padding: 14.6mm 20mm; display: grid; grid-template-columns: repeat(3, 54mm); grid-auto-rows: 85.6mm; gap: 4mm; page-break-after: always; }
.sheet:last-child { page-break-after: auto; }
.card { width: 54mm; height: 85.6mm; border: 0.2mm solid #bbb; border-radius: 2.5mm; overflow: hidden; display: flex; flex-direction: column; background: #fff; }
.head { background: #1e3a8a; color: #fff; padding: 1.6mm 2mm; display: flex; gap: 1.6mm; align-items: center; min-height: 13mm; }
.head img { width: 9mm; height: 9mm; object-fit: contain; background: #fff; border-radius: 1mm; padding: 0.3mm; flex: none; }
.head .school { font-weight: 700; font-size: 7.4pt; line-height: 1.15; }
.head .meta { font-size: 5.2pt; opacity: 0.9; line-height: 1.2; }
.title { text-align: center; font-size: 6.4pt; font-weight: 600; color: #1e3a8a; background: #e8edf8; padding: 0.5mm 0; }
.body { flex: 1; padding: 1.6mm 2.2mm 0; display: flex; flex-direction: column; align-items: center; }
.photo { width: 20mm; height: 26.6mm; border: 0.3mm solid #1e3a8a; border-radius: 1mm; object-fit: cover; background: #f1f1f1; }
.nophoto { display: flex; align-items: center; justify-content: center; font-size: 5.5pt; color: #999; }
.name { margin-top: 1.2mm; font-weight: 700; font-size: 8.6pt; line-height: 1.15; text-align: center; }
.name2 { font-size: 6pt; color: #444; text-align: center; line-height: 1.2; }
.info { width: 100%; margin-top: 1mm; font-size: 6.1pt; line-height: 1.3; border-collapse: collapse; }
.info td { padding: 0; vertical-align: top; }
.info td:first-child { color: #555; width: 1%; white-space: nowrap; padding-right: 1.2mm; }
.info td:last-child { font-weight: 600; }
.foot { display: flex; align-items: flex-end; justify-content: space-between; padding: 0 2.2mm 1.4mm; }
.qr { width: 14mm; height: 14mm; margin-left: -0.8mm; }
.qr svg { width: 100%; height: 100%; }
.sign { text-align: center; font-size: 5.2pt; color: #333; width: 22mm; }
.sign img { height: 6.5mm; max-width: 22mm; object-fit: contain; display: block; margin: 0 auto; }
.sign .line { border-top: 0.2mm solid #555; padding-top: 0.3mm; margin-top: 0.3mm; }
.valid { background: #1e3a8a; color: #fff; text-align: center; font-size: 5.4pt; padding: 0.6mm 0; }
`;

function card(c: IdCardData["cards"][number], o: Options): SafeHtml {
  const { labels: l, data, bn } = o;
  const name = bn ? c.nameBn : c.nameEn;
  const other = bn ? c.nameEn : c.nameBn;
  const row = (label: string, value: string | null) => (value ? html`<tr><td>${label}</td><td>: ${value}</td></tr>` : null);
  return html`
<div class="card">
  <div class="head">
    ${data.school.logo ? html`<img src="${data.school.logo}" alt="">` : null}
    <div>
      <div class="school">${bn ? data.school.nameBn : data.school.nameEn}</div>
      <div class="meta">${[data.school.address, data.school.eiin ? `${l.eiin}: ${data.school.eiin}` : null].filter(Boolean).join(" · ")}</div>
    </div>
  </div>
  <div class="title">${l.title}</div>
  <div class="body">
    ${c.photo ? html`<img class="photo" src="${c.photo}" alt="">` : html`<div class="photo nophoto"></div>`}
    <div class="name">${name}</div>
    <div class="name2">${other}</div>
    <table class="info">
      ${row(l.studentId, c.studentCode)}
      ${row(l.class, `${bn ? c.class.nameBn : c.class.nameEn} · ${l.section} ${c.section}`)}
      ${row(l.roll, o.formatNumber(c.roll))}
      ${c.group ? row(l.group, bn ? c.group.nameBn : c.group.nameEn) : null}
      ${row(l.blood, c.bloodGroup)}
      ${row(l.guardianPhone, c.guardianPhone)}
    </table>
  </div>
  <div class="foot">
    <div class="qr">${trusted(c.qrSvg)}</div>
    <div class="sign">
      ${data.school.signature ? html`<img src="${data.school.signature}" alt="">` : html`<div style="height:6.5mm"></div>`}
      <div class="line">${l.headTeacher}</div>
    </div>
  </div>
  <div class="valid">${l.session}: ${c.session} · ${l.validUntil}: ${o.formatDate(c.validUntil)}</div>
</div>`;
}

export function idCardsHtml(o: Options): string {
  const pages: SafeHtml[] = [];
  for (let i = 0; i < o.data.cards.length; i += 9) {
    pages.push(html`<div class="sheet">${o.data.cards.slice(i, i + 9).map((c) => card(c, o))}</div>`);
  }
  return String(html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${pages}</body></html>`);
}
