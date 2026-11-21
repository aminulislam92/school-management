// Teachers' and staff ID cards: the student card's size, layout and colours (id-cards.ts), the
// front right above its own back, 5 on an A4 landscape page. Front: photo, name, designation, the
// card number (also as a barcode), a teacher's main subject, blood group, joining date, the head's
// signature, the day printed; back: date of birth, mobile, emergency contact, address, a QR to
// the profile, where to return a found card, the platform's credit. Print at 100%.
import "server-only";
import type { StaffIdCardData } from "@/server/staff/id-cards";
import { html, trusted, type SafeHtml } from "../html";
import { ID_CARD_CSS, ID_CARDS_PER_PAGE } from "./id-cards";

export type StaffIdCardLabels = {
  teacherTitle: string;
  staffTitle: string;
  designation: string;
  cardNo: string;
  indexNo: string;
  subject: string;
  blood: string;
  joined: string;
  headTeacher: string;
  issued: string;
  eiin: string;
  // the back
  info: string;
  dateOfBirth: string;
  mobile: string;
  emergency: string;
  address: string;
  ifFound: string;
  phone: string;
};

type Options = {
  data: StaffIdCardData;
  labels: StaffIdCardLabels;
  bn: boolean;
  fontCss: string;
  formatDate: (ymd: string) => string;
  /** the day the cards are printed, "YYYY-MM-DD" */
  today: string;
  credit?: string | null;
};

type Card = StaffIdCardData["cards"][number];

// a staff card's own touches: a green band for other staff, the designation under the name
const CSS = `
.card.staff .head, .card.staff .valid, .card.staff.back .band, .card.staff.back .credit { background: #065f46; }
.card.staff .title { color: #065f46; background: #e6f4ef; }
.card.staff .photo { border-color: #065f46; }
.card.staff.back .return .school, .card.staff.back .return .web { color: #065f46; }
.post { font-size: 6.4pt; font-weight: 600; color: #1e3a8a; text-align: center; line-height: 1.2; margin-top: 0.3mm; }
.card.staff .post { color: #065f46; }
`;

const row = (label: string, value: SafeHtml | string | null) => (value ? html`<tr><td>${label}</td><td>: ${value}</td></tr>` : null);

function front(c: Card, o: Options): SafeHtml {
  const { labels: l, data, bn } = o;
  const name = (bn ? c.nameBn : c.nameEn) || c.nameEn;
  const other = bn ? c.nameEn : c.nameBn;
  return html`
<div class="card front${c.teacher ? "" : " staff"}">
  <div class="head">
    ${data.school.logo ? html`<img src="${data.school.logo}" alt="">` : null}
    <div>
      <div class="school">${bn ? data.school.nameBn : data.school.nameEn}</div>
      <div class="meta">${[data.school.address, data.school.eiin ? `${l.eiin}: ${data.school.eiin}` : null].filter(Boolean).join(" · ")}</div>
    </div>
  </div>
  <div class="title">${c.teacher ? l.teacherTitle : l.staffTitle}</div>
  <div class="body">
    ${c.photo ? html`<img class="photo" src="${c.photo}" alt="">` : html`<div class="photo nophoto"></div>`}
    <div class="name">${name}</div>
    ${other && other !== name ? html`<div class="name2">${other}</div>` : null}
    <div class="post">${c.designation}</div>
    <table class="info">
      ${row(l.cardNo, c.cardNo)}
      ${row(l.indexNo, c.indexNo)}
      ${c.mainSubject ? row(l.subject, bn ? c.mainSubject.nameBn : c.mainSubject.nameEn) : null}
      ${row(l.blood, c.bloodGroup)}
      ${c.joiningDate ? row(l.joined, o.formatDate(c.joiningDate)) : null}
    </table>
  </div>
  <div class="foot">
    <div class="barcode">${c.barcodeSvg ? trusted(c.barcodeSvg) : null}</div>
    <div class="sign">
      ${data.school.signature ? html`<img src="${data.school.signature}" alt="">` : html`<div style="height:6.5mm"></div>`}
      <div class="line">${l.headTeacher}</div>
    </div>
  </div>
  <div class="valid">${l.issued}: ${o.formatDate(o.today)}</div>
</div>`;
}

function back(c: Card, o: Options): SafeHtml {
  const { labels: l, data, bn } = o;
  const e = c.emergency;
  return html`
<div class="card back${c.teacher ? "" : " staff"}">
  <div class="band">${l.info}</div>
  <div class="facts">
    <table class="info">
      ${c.dateOfBirth ? row(l.dateOfBirth, o.formatDate(c.dateOfBirth)) : null}
      ${row(l.mobile, c.phone)}
      ${e ? row(l.emergency, `${e.name}${e.relation ? ` (${e.relation})` : ""}, ${e.phone}`) : null}
      ${c.address ? html`<tr><td>${l.address}</td><td><span class="addr">: ${c.address}</span></td></tr>` : null}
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

export function staffIdCardsHtml(o: Options): string {
  const pages: SafeHtml[] = [];
  for (let i = 0; i < o.data.cards.length; i += ID_CARDS_PER_PAGE) {
    const batch = o.data.cards.slice(i, i + ID_CARDS_PER_PAGE);
    pages.push(html`<div class="sheet">${batch.map((c) => html`<div class="pair">${front(c, o)}${back(c, o)}</div>`)}</div>`);
  }
  return String(html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(ID_CARD_CSS)}${trusted(CSS)}</style></head>
<body>${pages}</body></html>`);
}
