// A fee receipt (US-6.6) in two sizes from the same data:
//   "a5"      — A5 portrait for an ordinary printer (half an A4 sheet)
//   "thermal" — an 80 mm receipt-printer roll: black only, one column, as long as needed
// A VOID receipt still prints, with a big "বাতিল / VOID" across it and the reason.
import "server-only";
import type { ReceiptData } from "@/server/fees/receipts";
import { html, trusted, type SafeHtml } from "../html";

export type ReceiptSize = "a5" | "thermal";
export const RECEIPT_SIZES: readonly ReceiptSize[] = ["a5", "thermal"];

export type ReceiptLabels = {
  title: string;
  receiptNo: string;
  date: string;
  student: string;
  studentId: string;
  classLine: string; // already filled in: "ষষ্ঠ শ্রেণি (A) · রোল ১"
  session: string;
  guardian: string;
  sl: string;
  description: string;
  amount: string;
  total: string;
  inWords: string;
  method: string; // already the method's name
  methodLabel: string;
  trxId: string;
  collectedBy: string;
  signature: string;
  void: string;
  voidReason: string;
  footer: string;
  eiin: string;
  phone: string;
};

type Options = {
  data: ReceiptData;
  size: ReceiptSize;
  labels: ReceiptLabels;
  bn: boolean;
  fontCss: string;
  date: string; // formatted date + time of the payment
  money: (amount: string) => string; // "৳১,২৫০"
  words: string; // the amount in words
  number: (n: number) => string;
};

const BASE = `
/* No letter-spacing anywhere: it pulls Bangla conjuncts and vowel signs apart. */
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
table { width: 100%; border-collapse: collapse; }
.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.void-stamp { position: absolute; left: 50%; top: 45%; transform: translate(-50%, -50%) rotate(-24deg); border: 1mm solid #b91c1c; color: #b91c1c; font-weight: 700; padding: 1mm 6mm; border-radius: 2mm; opacity: 0.55; white-space: nowrap; }
`;

const A5 = `
@page { size: A5 portrait; margin: 9mm 10mm; }
body { font-size: 9.5pt; line-height: 1.35; }
.sheet { position: relative; min-height: 190mm; display: flex; flex-direction: column; }
.head { display: flex; gap: 3mm; align-items: center; border-bottom: 0.4mm solid #1e3a8a; padding-bottom: 2.5mm; }
.head img { width: 15mm; height: 15mm; object-fit: contain; flex: none; }
.head .school { font-size: 14pt; font-weight: 700; color: #1e3a8a; line-height: 1.15; }
.head .meta { font-size: 8pt; color: #444; }
.title { margin: 3mm auto 0; text-align: center; font-weight: 700; font-size: 11pt; border: 0.3mm solid #1e3a8a; color: #1e3a8a; border-radius: 4mm; padding: 0.5mm 6mm; width: fit-content; }
.top { display: flex; justify-content: space-between; margin-top: 3mm; font-size: 9pt; }
.top b { font-family: monospace; font-size: 10pt; }
.who { margin-top: 2.5mm; border: 0.2mm solid #ccc; border-radius: 1.5mm; padding: 2mm 3mm; }
.who td { padding: 0.3mm 0; vertical-align: top; }
.who td.k { color: #555; width: 22mm; white-space: nowrap; }
.who .name { font-weight: 700; font-size: 10.5pt; }
.items { margin-top: 3mm; }
.items th { background: #e8edf8; color: #1e3a8a; font-weight: 600; text-align: left; padding: 1.2mm 2mm; border: 0.2mm solid #c7d2ea; }
.items td { padding: 1.2mm 2mm; border: 0.2mm solid #ddd; }
.items th.num, .items td.num { text-align: right; }
.items .sl { width: 9mm; text-align: center; }
.items tr.total td { font-weight: 700; background: #f6f7fb; }
.words { margin-top: 2mm; font-size: 9pt; }
.words span { font-weight: 600; }
.pay { margin-top: 1.5mm; font-size: 9pt; color: #333; }
.void-note { margin-top: 2mm; color: #b91c1c; font-size: 9pt; }
.void-stamp { font-size: 30pt; }
.sign { margin-top: auto; display: flex; justify-content: space-between; align-items: flex-end; padding-top: 14mm; font-size: 8.5pt; }
.sign .line { border-top: 0.25mm solid #444; padding-top: 0.6mm; min-width: 38mm; text-align: center; }
.foot { margin-top: 3mm; text-align: center; font-size: 7.5pt; color: #777; }
`;

const THERMAL = `
body { width: 80mm; padding: 3mm 4mm 5mm; font-size: 9pt; line-height: 1.3; color: #000; }
.sheet { position: relative; }
.center { text-align: center; }
.school { font-size: 11.5pt; font-weight: 700; line-height: 1.15; }
.meta { font-size: 7.5pt; }
.title { margin-top: 1.5mm; font-weight: 700; font-size: 10pt; }
hr { border: 0; border-top: 0.3mm dashed #000; margin: 1.6mm 0; }
.kv td { padding: 0.2mm 0; vertical-align: top; }
.kv td.k { width: 1%; white-space: nowrap; padding-right: 2mm; }
.items td { padding: 0.5mm 0; vertical-align: top; }
.items tr.total td { font-weight: 700; font-size: 10.5pt; border-top: 0.3mm solid #000; padding-top: 1mm; }
.words { font-size: 8.5pt; margin-top: 1mm; }
.void-stamp { font-size: 20pt; color: #000; border-color: #000; opacity: 0.5; }
.foot { margin-top: 2mm; font-size: 7.5pt; text-align: center; }
`;

const schoolMeta = (o: Options) =>
  [o.data.school.address, o.data.school.phone ? `${o.labels.phone}: ${o.data.school.phone}` : null, o.data.school.eiin ? `${o.labels.eiin}: ${o.data.school.eiin}` : null].filter(Boolean).join(" · ");

function a5(o: Options): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const s = d.student;
  const row = (k: string, v: string | SafeHtml | null) => (v ? html`<tr><td class="k">${k}</td><td>: ${v}</td></tr>` : null);
  return html`
<div class="sheet">
  <div class="head">
    ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
    <div>
      <div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div>
      <div class="meta">${schoolMeta(o)}</div>
    </div>
  </div>
  <div class="title">${l.title}</div>
  <div class="top"><span>${l.receiptNo}: <b>${d.payment.receiptNo}</b></span><span>${l.date}: ${o.date}</span></div>
  <div class="who"><table>
    <tr><td class="k">${l.student}</td><td>: <span class="name">${bn ? s.nameBn : s.nameEn}</span></td></tr>
    ${row(l.studentId, s.studentCode)}
    ${row(l.session, html`${s.session} · ${l.classLine}`)}
    ${row(l.guardian, s.guardian ? `${s.guardian.name} (${s.guardian.phone})` : null)}
  </table></div>
  <table class="items">
    <tr><th class="sl">${l.sl}</th><th>${l.description}</th><th class="num">${l.amount}</th></tr>
    ${d.lines.map((x, i) => html`<tr><td class="sl">${o.number(i + 1)}</td><td>${x.title}</td><td class="num">${o.money(x.amount)}</td></tr>`)}
    <tr class="total"><td></td><td>${l.total}</td><td class="num">${o.money(d.payment.amount)}</td></tr>
  </table>
  <p class="words">${l.inWords}: <span>${o.words}</span></p>
  <p class="pay">${l.methodLabel}: ${l.method}${d.payment.trxId ? html` · ${l.trxId}: <b>${d.payment.trxId}</b>` : null}</p>
  ${d.payment.status === "VOID" ? html`<p class="void-note">${l.voidReason}: ${d.payment.voidReason ?? ""}</p><div class="void-stamp">${l.void}</div>` : null}
  <div class="sign">
    <span>${l.collectedBy}: ${bn ? d.payment.collectedBy.nameBn : d.payment.collectedBy.nameEn}</span>
    <span class="line">${l.signature}</span>
  </div>
  <p class="foot">${l.footer}</p>
</div>`;
}

function thermal(o: Options): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const s = d.student;
  const row = (k: string, v: string | null) => (v ? html`<tr><td class="k">${k}</td><td>${v}</td></tr>` : null);
  return html`
<div class="sheet">
  <div class="center">
    <div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div>
    <div class="meta">${schoolMeta(o)}</div>
    <div class="title">${l.title}</div>
  </div>
  <hr>
  <table class="kv">
    ${row(l.receiptNo, d.payment.receiptNo)}
    ${row(l.date, o.date)}
    ${row(l.student, bn ? s.nameBn : s.nameEn)}
    ${row(l.studentId, s.studentCode)}
    ${row(l.session, `${s.session} · ${l.classLine}`)}
  </table>
  <hr>
  <table class="items">
    ${d.lines.map((x) => html`<tr><td>${x.title}</td><td class="num">${o.money(x.amount)}</td></tr>`)}
    <tr class="total"><td>${l.total}</td><td class="num">${o.money(d.payment.amount)}</td></tr>
  </table>
  <p class="words">${o.words}</p>
  <hr>
  <table class="kv">
    ${row(l.methodLabel, l.method)}
    ${row(l.trxId, d.payment.trxId)}
    ${row(l.collectedBy, bn ? d.payment.collectedBy.nameBn : d.payment.collectedBy.nameEn)}
  </table>
  ${d.payment.status === "VOID" ? html`<hr><p>${l.voidReason}: ${d.payment.voidReason ?? ""}</p><div class="void-stamp">${l.void}</div>` : null}
  <p class="foot">${l.footer}</p>
</div>`;
}

export function receiptHtml(o: Options): string {
  const css = BASE + (o.size === "a5" ? A5 : THERMAL);
  return html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(css)}</style></head>
<body>${o.size === "a5" ? a5(o) : thermal(o)}</body></html>`.value;
}
