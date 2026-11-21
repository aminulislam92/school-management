// A certificate from the register (T13.3: the transfer certificate) as an A4 page: the school's
// letterhead, the number and date, the title, the text with the student's details filled in, a
// small table of the facts, the QR that checks it (/verify/<code>), and the head's signature.
// A second print says "duplicate" (অনুলিপি) across the page, a cancelled one "cancelled". The
// words come from the caller (`t`), so the template stays free of next-intl; every value is
// escaped. The details come from the certificate's own copy (`data`), never from today's record.
import "server-only";
import { html, trusted, type SafeHtml } from "../html";

export type CertificateSchool = { nameBn: string; nameEn: string; eiin: string | null; phone: string | null; address: string; logo: string | null; signature: string | null };
type Named = { nameBn: string; nameEn: string } | null;

/** What a TC keeps (src/server/students/leaving.ts). */
export type TcData = {
  studentCode: string; nameBn: string; nameEn: string; fatherName: string | null; motherName: string | null; fatherNameEn: string | null; motherNameEn: string | null;
  dateOfBirth: string; admissionDate: string; leftOn: string; reason: string; conduct: string | null;
  class: Named; section: string | null; roll: number | null; group: Named; session: string | null; duesCleared: boolean;
};

type Options = {
  kind: "TC";
  data: TcData;
  number: string;
  issuedAt: string; // YYYY-MM-DD (Dhaka)
  school: CertificateSchool;
  qrSvg: string;
  verifyUrl: string;
  duplicate: boolean;
  cancelled: boolean;
  bn: boolean;
  fontCss: string;
  t: (key: string, values?: Record<string, string | number>) => string;
  date: (ymd: string) => string;
  number_: (n: number) => string;
};

const CSS = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
@page { size: A4 portrait; margin: 14mm 16mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 11pt; line-height: 1.55; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { position: relative; min-height: 265mm; border: 0.6mm double #1e3a5f; padding: 9mm 11mm 8mm; display: flex; flex-direction: column; }
.head { text-align: center; border-bottom: 0.4mm solid #1e3a5f; padding-bottom: 3mm; }
.head img { width: 18mm; height: 18mm; object-fit: contain; display: block; margin: 0 auto 1.5mm; }
.head .school { font-size: 18pt; font-weight: 700; color: #1e3a5f; line-height: 1.2; }
.head .meta { font-size: 9pt; color: #444; }
.row { display: flex; justify-content: space-between; margin-top: 4mm; font-size: 10pt; }
.title { text-align: center; margin: 7mm 0 6mm; }
.title b { display: inline-block; font-size: 17pt; color: #1e3a5f; border-bottom: 0.5mm solid #1e3a5f; padding: 0 4mm 0.5mm; }
.title div { font-size: 10pt; color: #444; margin-top: 1mm; }
.text { text-align: justify; font-size: 11.5pt; line-height: 1.95; }
.text b { font-weight: 700; }
.facts { width: 100%; border-collapse: collapse; margin-top: 6mm; font-size: 10pt; }
.facts td { border: 0.25mm solid #c5d0dc; padding: 1.2mm 2.5mm; }
.facts td.k { background: #f3f6f9; color: #4a5a6b; width: 32mm; white-space: nowrap; }
.wish { margin-top: 6mm; font-size: 11.5pt; }
.foot { margin-top: auto; padding-top: 10mm; display: flex; justify-content: space-between; align-items: flex-end; }
.qr { text-align: center; font-size: 7.5pt; color: #444; width: 34mm; }
.qr svg { width: 24mm; height: 24mm; display: block; margin: 0 auto 1mm; }
.qr .url { overflow-wrap: anywhere; }
.sign { text-align: center; width: 55mm; font-size: 10pt; }
.sign img { height: 14mm; max-width: 50mm; object-fit: contain; display: block; margin: 0 auto; }
.sign .line { border-top: 0.3mm solid #333; padding-top: 1mm; margin-top: 1mm; }
.mark { position: absolute; top: 42%; left: 0; right: 0; text-align: center; transform: rotate(-24deg); font-size: 64pt; font-weight: 700; color: rgba(185, 28, 28, 0.13); pointer-events: none; }
.mark.dup { color: rgba(30, 58, 95, 0.1); }
`;

const named = (x: Named, bn: boolean) => (x ? (bn ? x.nameBn : x.nameEn) : null);

function tcBody(o: Options): SafeHtml {
  const { data: d, t, bn } = o;
  const dash = "—";
  const name = bn ? d.nameBn : d.nameEn;
  const father = (bn ? d.fatherName : d.fatherNameEn || d.fatherName) || dash;
  const mother = (bn ? d.motherName : d.motherNameEn || d.motherName) || dash;
  const cls = named(d.class, bn) ?? dash;
  // the sentence with the details in bold (each value escaped, then put in place)
  const b = (v: string) => `\u0000${v.replace(/[\u0000\u0001]/g, "")}\u0001`;
  const text = t("tc.text", {
    name: b(name), father: b(father), mother: b(mother), dob: b(o.date(d.dateOfBirth)), class: b(cls), section: b(d.section ?? dash),
    roll: b(d.roll === null ? dash : o.number_(d.roll)), session: b(d.session ?? dash), admitted: b(o.date(d.admissionDate)), left: b(o.date(d.leftOn)),
    reason: b(d.reason), conduct: b(d.conduct || t("tc.conductDefault")),
  });
  const parts = String(html`${text}`).split(/\u0000|\u0001/);
  const rich = parts.map((p, i) => (i % 2 ? `<b>${p}</b>` : p)).join("");
  return html`
<div class="title"><b>${t("tc.title")}</b><div>${t("tc.subtitle")}</div></div>
<p class="text">${trusted(rich)} ${d.duesCleared ? t("tc.duesCleared") : null}</p>
<table class="facts">
  <tr><td class="k">${t("studentId")}</td><td>${d.studentCode}</td><td class="k">${t("session")}</td><td>${d.session ?? dash}</td></tr>
  <tr><td class="k">${t("class")}</td><td>${cls}${d.section ? ` · ${d.section}` : ""}</td><td class="k">${t("group")}</td><td>${named(d.group, bn) ?? dash}</td></tr>
  <tr><td class="k">${t("nameOther")}</td><td colspan="3">${bn ? d.nameEn : d.nameBn}</td></tr>
</table>
<p class="wish">${t("tc.wish")}</p>`;
}

export function certificateHtml(o: Options): string {
  const { school: s, t, bn } = o;
  const meta = [s.address, s.eiin ? `EIIN: ${s.eiin}` : null, s.phone].filter(Boolean).join(" · ");
  const body = html`
<div class="page">
  ${o.cancelled ? html`<div class="mark">${t("cancelledMark")}</div>` : o.duplicate ? html`<div class="mark dup">${t("duplicateMark")}</div>` : null}
  <div class="head">
    ${s.logo ? html`<img src="${s.logo}" alt="">` : null}
    <div class="school">${bn ? s.nameBn : s.nameEn}</div>
    <div class="meta">${meta}</div>
  </div>
  <div class="row"><span>${t("number")}: <b>${o.number}</b></span><span>${t("date")}: <b>${o.date(o.issuedAt)}</b></span></div>
  ${tcBody(o)}
  <div class="foot">
    <div class="qr">${trusted(o.qrSvg)}<div>${t("scan")}</div><div class="url">${o.verifyUrl}</div></div>
    <div class="sign">
      ${s.signature ? html`<img src="${s.signature}" alt="">` : html`<div style="height:14mm"></div>`}
      <div class="line">${t("headTeacher")}</div>
      <div>${bn ? s.nameBn : s.nameEn}</div>
    </div>
  </div>
</div>`;
  return String(html`<!doctype html>
<html lang="${bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(CSS)}</style></head>
<body>${body}</body></html>`);
}
