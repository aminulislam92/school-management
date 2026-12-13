// Student ID cards: the standard card size (CR80, 54 × 85.6 mm, portrait), two parts.
// Each card's front sits right above its own back, so the two are cut out together and put back
// to back (in a laminating pouch or PVC holder). A4 landscape: 5 cards side by side per page.
// Front: the student code as a barcode (a scanner types it into the website's search); back: the
// QR to the profile, the school's website under its phone, the platform's credit in the bottom border.
// Thin grey lines to cut along. Print at 100% ("actual size").
// layout "pvc": for a PVC card printer (Zebra, Evolis …) — each page is one face of one card, exactly
// 54 × 85.6 mm (front, back, front, back …: duplex), without cutting lines or drawn corners.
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
  session: string;
  validUntil: string;
  /** "{class} পর্যন্ত" — the card is good while the student is in this class */
  untilClass: (className: string) => string;
  headTeacher: string;
  eiin: string;
  // the back
  info: string;
  dateOfBirth: string;
  guardian: string;
  mobile: string;
  address: string;
  relations: Record<"FATHER" | "MOTHER" | "OTHER", string>;
  ifFound: string;
  phone: string;
};

type Options = {
  data: IdCardData;
  labels: IdCardLabels;
  bn: boolean;
  fontCss: string;
  formatDate: (ymd: string) => string;
  formatNumber: (n: number) => string;
  /** the platform's line ("Software developed by …") for the back's bottom border; null = none */
  credit?: string | null;
  /** "sheet" (default): 5 cards on A4 to cut; "pvc": one face per card-sized page */
  layout?: CardLayout;
};

type Card = IdCardData["cards"][number];

/** Cards on one A4 landscape page: front above back. */
export const ID_CARDS_PER_PAGE = 5;

export type CardLayout = "sheet" | "pvc";
export const cardLayoutOf = (v: string | null | undefined): CardLayout => (v === "pvc" ? "pvc" : "sheet");

/** After ID_CARD_CSS, for the PVC layout: the page is the card; nothing drawn around it. */
export const ID_CARD_PVC_CSS = `
@page { size: 54mm 85.6mm; margin: 0; }
.pvc .card { border: 0; border-radius: 0; break-after: page; }
.pvc .card:last-child { break-after: auto; }
`;

/** The body for either layout: cards (front + back) laid out on sheets, or one face per page. */
export function cardPages<C>(cards: readonly C[], face: (c: C) => [SafeHtml, SafeHtml], layout: CardLayout): SafeHtml {
  if (layout === "pvc") return html`<div class="pvc">${cards.map((c) => face(c))}</div>`;
  const pages: SafeHtml[] = [];
  for (let i = 0; i < cards.length; i += ID_CARDS_PER_PAGE) {
    pages.push(html`<div class="sheet">${cards.slice(i, i + ID_CARDS_PER_PAGE).map((c) => html`<div class="pair">${face(c)}</div>`)}</div>`);
  }
  return html`${pages}`;
}

/** Shared with the staff cards (staff-id-cards.ts): the same size, colours and parts. */
export const ID_CARD_CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { width: 297mm; height: 210mm; padding: 18mm 7.5mm 0; display: flex; gap: 3mm; }
.pair { display: flex; flex-direction: column; gap: 2mm; }
/* a page before every sheet but the first (not "after each but the last": the PDF credit is added after the sheets) */
.sheet + .sheet { break-before: page; }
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
.barcode { line-height: 0; }
.barcode svg { display: block; }
.sign { text-align: center; font-size: 5.2pt; color: #333; width: 18mm; flex: none; }
.sign img { height: 6.5mm; max-width: 18mm; object-fit: contain; display: block; margin: 0 auto; }
.sign .line { border-top: 0.2mm solid #555; padding-top: 0.3mm; margin-top: 0.3mm; }
.valid { background: #1e3a8a; color: #fff; text-align: center; font-size: 5.6pt; padding: 0.7mm 1mm; line-height: 1.25; }

/* the back */
.back .band { background: #1e3a8a; color: #fff; text-align: center; font-weight: 600; font-size: 7pt; padding: 1.4mm 0; }
.back .facts { padding: 2.2mm 2.6mm 0; }
.back .facts .info { margin-top: 0; font-size: 6.8pt; line-height: 1.35; }
.back .facts .info td { padding-bottom: 0.9mm; }
.back .facts .info td:last-child { overflow-wrap: anywhere; }
.back .addr { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.back .qr { width: 13mm; height: 13mm; margin: auto auto 1.2mm; }
.back .qr svg { width: 100%; height: 100%; display: block; }
.back .return { margin: 0 2.6mm; border-top: 0.2mm dashed #94a3b8; padding: 1.4mm 0 1.6mm; text-align: center; }
.back .return .ask { font-size: 6pt; color: #333; line-height: 1.3; }
.back .return .school { margin-top: 1.2mm; font-weight: 700; font-size: 7.4pt; color: #1e3a8a; line-height: 1.2; }
.back .return .line { font-size: 5.8pt; color: #333; line-height: 1.3; }
.back .return .web { font-size: 5.8pt; color: #1e3a8a; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.back .credit { background: #1e3a8a; color: #fff; text-align: center; font-size: 5.4pt; padding: 0.8mm 1mm; min-height: 2.4mm; overflow-wrap: anywhere; }
`;

const row = (label: string, value: SafeHtml | string | null) => (value ? html`<tr><td>${label}</td><td>: ${value}</td></tr>` : null);
const className = (c: Card, bn: boolean) => (bn ? c.class.nameBn : c.class.nameEn);

function front(c: Card, o: Options): SafeHtml {
  const { labels: l, data, bn } = o;
  const name = bn ? c.nameBn : c.nameEn;
  const other = bn ? c.nameEn : c.nameBn;
  return html`
<div class="card front">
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
      ${row(l.class, `${className(c, bn)} · ${l.section} ${c.section}`)}
      ${row(l.roll, o.formatNumber(c.roll))}
      ${c.group ? row(l.group, bn ? c.group.nameBn : c.group.nameEn) : null}
      ${row(l.blood, c.bloodGroup)}
    </table>
  </div>
  <div class="foot">
    <div class="barcode">${c.barcodeSvg ? trusted(c.barcodeSvg) : null}</div>
    <div class="sign">
      ${data.school.signature ? html`<img src="${data.school.signature}" alt="">` : html`<div style="height:6.5mm"></div>`}
      <div class="line">${l.headTeacher}</div>
    </div>
  </div>
  <div class="valid">${l.validUntil}: ${l.untilClass(className(c, bn))} (${o.formatDate(c.validUntil)})</div>
</div>`;
}

function back(c: Card, o: Options): SafeHtml {
  const { labels: l, data, bn } = o;
  const g = c.guardian;
  return html`
<div class="card back">
  <div class="band">${l.info}</div>
  <div class="facts">
    <table class="info">
      ${row(l.dateOfBirth, o.formatDate(c.dateOfBirth))}
      ${g ? row(l.guardian, `${g.name} (${g.relation === "OTHER" && g.relationLabel ? g.relationLabel : l.relations[g.relation]})`) : null}
      ${row(l.mobile, g?.phone ?? null)}
      ${c.address ? html`<tr><td>${l.address}</td><td><span class="addr">: ${c.address}</span></td></tr>` : null}
      ${row(l.session, c.session)}
    </table>
  </div>
  <div class="qr">${trusted(c.qrSvg)}</div>
  <div class="return">
    <div class="ask">${l.ifFound}</div>
    <div class="school">${bn ? data.school.nameBn : data.school.nameEn}</div>
    ${data.school.address ? html`<div class="line">${data.school.address}</div>` : null}
    ${data.school.phone ? html`<div class="line">${l.phone}: ${data.school.phone}</div>` : null}
    <div class="web">${data.school.website}</div>
  </div>
  <div class="credit">${o.credit ?? ""}</div>
</div>`;
}


export function idCardsHtml(o: Options): string {
  const layout = o.layout ?? "sheet";
  return String(html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(ID_CARD_CSS)}${trusted(layout === "pvc" ? ID_CARD_PVC_CSS : "")}</style></head>
<body>${cardPages(o.data.cards, (c) => [front(c, o), back(c, o)], layout)}</body></html>`);
}
