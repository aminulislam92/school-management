// A fee receipt (US-6.6) in three sizes from the same data:
//   "a4"      — the default: one A4 sheet with two copies, the student's above and the office's
//               below, a dashed line to cut between (a long receipt: each copy on its own page)
//   "a5"      — A5 portrait for an ordinary printer (half an A4 sheet), one copy
//   "thermal" — an 80 mm receipt-printer roll: black only, one column, as long as needed
// A4 and A5 also carry: the Student ID as a barcode over the student's name (the mobile scanner
// opens the student's dues) and the receipt number's barcode on the right, a QR to the public
// check page (/r/…, anyone can see the receipt is real and not void), all the fees owed step by
// step as they stood when it was made (every line, total, paid before, paid now, remaining due),
// who prepared it and when, a round seal (school name, two stars, "fee received"; PAID when
// nothing is left to pay, DUE otherwise) and the platform's credit line in each copy.
// A VOID receipt still prints, with a big "বাতিল / VOID" and the reason.
import "server-only";
import type { ReceiptData, ReceiptStatement, StatementItem } from "@/server/fees/receipts";
import { html, trusted, type SafeHtml } from "../html";

export type ReceiptSize = "a4" | "a5" | "thermal";
export const RECEIPT_SIZES: readonly ReceiptSize[] = ["a4", "a5", "thermal"];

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
  // the A4 / A5 extras
  studentCopy: string;
  officeCopy: string;
  paid: string; // the stamp
  verify: string; // "Check this receipt:"
  printed: string;
  payerSign: string; // "Guardian / Student"
  cutHere: string;
  paidBefore: string; // "paid on earlier receipts"
  totalPaid: string; // "paid on this receipt"
  remaining: string; // "still due (these fees)"
  preparedBy: string;
  preparedRole: string | null; // already the role's name: "হিসাবরক্ষক"
  sealReceived: string; // the seal's bottom arc: "ফি গৃহীত"
  sealDue: string; // the seal's middle when something is still due: "বকেয়া"
  lateFee: string; // statement rows: "বিলম্ব ফি"
  lateWaiver: string; // "বিলম্ব ফি মওকুফ"
};

/** The extras on A4 / A5 (left out in tests that don't need them). */
export type ReceiptExtras = {
  qrSvg: string;
  barcodeSvg: string | null; // the receipt number
  studentBarcodeSvg: string | null; // the Student ID, as on the ID card
  verifyUrl: string;
  printedAt: string;
  preparedAt: string; // when the receipt was made
  credit: string | null; // "Developed by …", in each copy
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
  /** a short month name, with the year or without: "অক্টো ২০২৬" / "জানু" */
  month?: (year: number, month: number, withYear: boolean) => string;
  extras?: ReceiptExtras;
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
.due5 { margin-top: 1.5mm; font-size: 9pt; }
.bottom5 { margin-top: auto; display: grid; grid-template-columns: 19mm 1fr 25mm 1fr; align-items: end; gap: 2.5mm; padding-top: 3mm; font-size: 7.8pt; }
.bottom5 .qr svg { width: 19mm; height: 19mm; display: block; }
.bottom5 .seal svg { width: 25mm; height: 25mm; display: block; transform: rotate(-10deg); opacity: 0.9; }
.bottom5 .line { border-top: 0.25mm solid #444; padding-top: 0.5mm; text-align: center; }
.sheet.x .items td { padding: 0.8mm 2mm; }
.sheet.x .items th { padding: 0.9mm 2mm; }
.sheet.x .who { padding: 1.5mm 3mm; }
.items tr.sub td { font-size: 8.5pt; }
.codes { display: flex; justify-content: space-between; margin-top: 2.5mm; font-size: 6.5pt; line-height: 1; color: #333; }
.codes svg { display: block; margin-bottom: 0.6mm; }
.codes .r { text-align: right; }
.codes .r svg { margin-left: auto; }
.items tr.left td { font-weight: 700; color: #b91c1c; }
.prep { text-align: center; font-size: 8pt; line-height: 1.25; }
.prep .pname { font-weight: 600; }
.sign { margin-top: 6mm; display: flex; justify-content: space-between; align-items: flex-end; padding-top: 6mm; font-size: 8.5pt; }
.sign .line { border-top: 0.25mm solid #444; padding-top: 0.6mm; min-width: 38mm; text-align: center; }
.foot { margin-top: 3mm; text-align: center; font-size: 7.5pt; color: #777; }
`;

const A4 = `
@page { size: A4 portrait; margin: 7mm 9mm 9mm; }
body { font-size: 9pt; line-height: 1.3; }
.copy { position: relative; height: 134mm; border: 0.3mm solid #1e3a8a; border-radius: 2mm; padding: 3.5mm 5mm 2.5mm; display: flex; flex-direction: column; overflow: hidden; }
.copy.long { height: auto; min-height: 134mm; page-break-after: always; }
.copy.long:last-child { page-break-after: auto; }
.cut { height: 11mm; display: flex; align-items: center; gap: 2mm; color: #888; font-size: 7pt; }
.cut::before, .cut::after { content: ""; flex: 1; border-top: 0.3mm dashed #999; }
.head { display: grid; grid-template-columns: 34mm 1fr 34mm; align-items: center; gap: 2mm; border-bottom: 0.4mm solid #1e3a8a; padding-bottom: 1.5mm; }
.head .logo { display: flex; justify-content: flex-start; }
.head .logo img { width: 13mm; height: 13mm; object-fit: contain; }
.head .mid { text-align: center; }
.head .school { font-size: 14pt; font-weight: 700; color: #1e3a8a; line-height: 1.15; }
.head .meta { font-size: 7.5pt; color: #444; }
.head .code { text-align: right; font-size: 6.5pt; color: #333; line-height: 1.1; }
.head .code svg { display: block; margin-left: auto; }
.titlebar { display: flex; justify-content: center; align-items: center; gap: 2mm; margin-top: 1.5mm; }
.titlebar .t, .codes .t { font-weight: 700; font-size: 11pt; color: #1e3a8a; line-height: 1.1; }
.titlebar .which, .codes .which { background: #1e3a8a; color: #fff; font-size: 7.5pt; padding: 0.3mm 2mm; border-radius: 1mm; }
.info { display: grid; grid-template-columns: 1fr 1fr; column-gap: 6mm; margin-top: 1.2mm; font-size: 8.5pt; line-height: 1.25; }
.info div { display: flex; gap: 1.5mm; padding: 0; }
.info .k { color: #555; min-width: 22mm; white-space: nowrap; }
.info .v { font-weight: 600; }
.items { margin-top: 1.5mm; font-size: 8.3pt; line-height: 1.2; }
.items th { background: #1e3a8a; color: #fff; font-weight: 600; text-align: left; padding: 0.6mm 2mm; }
.items td { padding: 0.35mm 2mm; border-bottom: 0.2mm solid #dde3ef; }
.items th.num, .items td.num { text-align: right; }
.items .sl { width: 9mm; text-align: center; }
.items tr.total td { font-weight: 700; background: #eef2fa; border-bottom: 0.3mm solid #1e3a8a; }
.items tr.due td { color: #333; }
.words { margin-top: 0.8mm; font-size: 8pt; }
.words span { font-weight: 600; }
.pay { font-size: 8pt; color: #333; }
.void-note { margin-top: 1mm; color: #b91c1c; font-size: 8.5pt; }
.void-stamp { font-size: 34pt; }
.bottom { margin-top: auto; display: grid; grid-template-columns: 19mm 1fr 27mm 1fr; align-items: end; gap: 3mm; padding-top: 1mm; font-size: 8pt; }
.bottom .qr svg { width: 18mm; height: 18mm; display: block; }
.bottom .line { border-top: 0.25mm solid #444; padding-top: 0.5mm; text-align: center; }
.bottom .by { text-align: center; font-size: 7.5pt; color: #333; }
.seal { justify-self: center; }
.seal svg { width: 26mm; height: 26mm; display: block; transform: rotate(-10deg); opacity: 0.9; }
.prep { text-align: center; font-size: 7.8pt; line-height: 1.25; }
.prep .pname { font-weight: 600; }
.items tr.sub td { color: #333; }
.items tr.sub.last td { border-bottom: 0.3mm solid #1e3a8a; font-weight: 600; }
.titlebar { flex-direction: column; gap: 0.6mm; }
.codes { display: grid; grid-template-columns: 1fr 1fr; column-gap: 6mm; margin-top: 1.5mm; font-size: 6.3pt; line-height: 1; color: #333; align-items: end; }
.codes.m { grid-template-columns: 1fr auto 1fr; }
.codes .mid { text-align: center; align-self: center; display: flex; flex-direction: column; align-items: center; gap: 0.8mm; }
.codes svg { display: block; margin-bottom: 0.6mm; }
.codes .r { text-align: right; }
.codes .r svg { margin-left: auto; }
.items tr.left td { font-weight: 700; color: #b91c1c; }
.foot { margin-top: 1mm; text-align: center; font-size: 6.5pt; color: #666; overflow-wrap: anywhere; line-height: 1.2; }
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

/**
 * The round seal: the school's name along the top, "fee received" along the bottom, a star on
 * each side, and PAID (green) or DUE (red) across the middle. Drawn as SVG so it prints the
 * same everywhere. The name's size shrinks with its length so it stays on the top arc.
 */
export function sealSvg(school: string, middle: string, bottom: string, due: boolean): SafeHtml {
  const c = due ? "#b91c1c" : "#15803d";
  const r = 10.6; // the text's circle (mm, in a 30 × 30 box)
  const top = Math.max(1.7, Math.min(2.9, (Math.PI * r * 0.92) / (Math.max(school.length, 6) * 0.56)));
  const mid = Math.min(4.6, 19 / (Math.max(middle.length, 3) * 0.62));
  return html`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30">
<defs>
  <path id="seal-top" d="M ${15 - r} 15 A ${r} ${r} 0 0 1 ${15 + r} 15"/>
  <path id="seal-bottom" d="M ${15 - r - 1.9} 15 A ${r + 1.9} ${r + 1.9} 0 0 0 ${15 + r + 1.9} 15"/>
</defs>
<g fill="none" stroke="${c}"><circle cx="15" cy="15" r="14.2" stroke-width="0.7"/><circle cx="15" cy="15" r="13.2" stroke-width="0.25"/><circle cx="15" cy="15" r="8.2" stroke-width="0.3"/></g>
<g fill="${c}" font-family="Hind Siliguri, sans-serif" font-weight="700">
  <text font-size="${top.toFixed(2)}"><textPath href="#seal-top" startOffset="50%" text-anchor="middle">${school}</textPath></text>
  <text font-size="2.6"><textPath href="#seal-bottom" startOffset="50%" text-anchor="middle">${bottom}</textPath></text>
  <text x="3.6" y="16" font-size="3" text-anchor="middle">★</text><text x="26.4" y="16" font-size="3" text-anchor="middle">★</text>
  <rect x="5.4" y="12" width="19.2" height="6" rx="0.6" fill="#fff" stroke="${c}" stroke-width="0.45"/>
  <text x="15" y="16.35" font-size="${mid.toFixed(2)}" text-anchor="middle">${middle}</text>
</g></svg>`;
}

const somethingDue = (st: ReceiptStatement | null) => !!st && Number(st.remaining) > 0;

function seal(o: Options): SafeHtml | null {
  if (o.data.payment.status !== "VALID") return null;
  const due = somethingDue(o.data.statement);
  return sealSvg(o.bn ? o.data.school.nameBn : o.data.school.nameEn, due ? o.labels.sealDue : o.labels.paid, o.labels.sealReceived, due);
}

/** Who prepared the receipt, and when — over the signature line. */
function prepared(o: Options): SafeHtml {
  const c = o.data.payment.collectedBy;
  return html`<div class="prep"><div class="pname">${o.bn ? c.nameBn : c.nameEn}${o.labels.preparedRole ? ` (${o.labels.preparedRole})` : ""}</div>${o.extras ? html`<div>${o.extras.preparedAt}</div>` : null}</div>`;
}

/** A discount or waiver is negative: "− ৳৫০". */
const signed = (o: Options, m: string) => (m.startsWith("-") ? `− ${o.money(m.slice(1))}` : o.money(m));

/** "জানু - অক্টো ২০২৬", "নভে ২০২৫ - ফেব ২০২৬", "সেপ্টে ২০২৬" */
function monthRange(o: Options, x: Extract<StatementItem, { kind: "monthly" }>): string {
  const m = o.month ?? ((y: number, mo: number, withYear: boolean) => (withYear ? `${mo}/${y}` : String(mo)));
  if (x.count === 1) return m(x.to.year, x.to.month, true);
  return `${m(x.from.year, x.from.month, x.from.year !== x.to.year)} - ${m(x.to.year, x.to.month, true)}`;
}

/** "মাসিক বেতন: জানু - অক্টো ২০২৬ (১০ × ৳৮০০)"; a line that isn't monthly keeps its own words. */
function itemTitle(o: Options, x: StatementItem): string {
  if (x.kind === "single") return x.title;
  const l = o.labels;
  const what = x.type === "FEE" ? (o.bn ? x.feeType.nameBn : x.feeType.nameEn) : x.type === "DISCOUNT" ? x.title : x.type === "LATE_FEE" ? l.lateFee : l.lateWaiver;
  return `${what}: ${monthRange(o, x)}${x.each ? ` (${o.number(x.count)} × ${signed(o, x.each)})` : ""}`;
}

/**
 * The table's rows. With the statement (PDF): every line of the fees owed step by step, then the
 * total, paid before (if any), paid now and the remaining due (all fees, right after this receipt).
 * Without it: one row per month paid and the total.
 */
function itemRows(o: Options): SafeHtml {
  const { data: d, labels: l } = o;
  const st = d.statement;
  const tr = (cls: string, k: string, v: string) => html`<tr class="${cls}"><td></td><td>${k}</td><td class="num">${v}</td></tr>`;
  if (!st) {
    return html`${d.lines.map((x, i) => html`<tr><td class="sl">${o.number(i + 1)}</td><td>${x.title}</td><td class="num">${o.money(x.amount)}</td></tr>`)}
    ${tr("total", l.total, o.money(d.payment.amount))}`;
  }
  return html`${st.items.map((x, i) => html`<tr><td class="sl">${o.number(i + 1)}</td><td>${itemTitle(o, x)}</td><td class="num">${signed(o, x.amount)}</td></tr>`)}
    ${tr("total", l.total, o.money(st.total))}
    ${Number(st.paidBefore) > 0 ? tr("sub", l.paidBefore, `− ${o.money(st.paidBefore)}`) : null}
    ${tr("sub", l.totalPaid, `− ${o.money(st.paidNow)}`)}
    ${tr(`sub last${Number(st.remaining) > 0 ? " left" : ""}`, l.remaining, o.money(st.remaining))}`;
}

/** The Student ID's barcode over the student's side, the receipt number's on the right. */
function codes(o: Options, middle: SafeHtml | null = null): SafeHtml | null {
  const x = o.extras;
  if (!x) return middle && html`<div class="titlebar">${middle}</div>`;
  return html`<div class="codes${middle ? " m" : ""}">
    <div>${x.studentBarcodeSvg ? trusted(x.studentBarcodeSvg) : null}${o.labels.studentId}: ${o.data.student.studentCode}</div>
    ${middle ? html`<div class="mid">${middle}</div>` : null}
    <div class="r">${x.barcodeSvg ? trusted(x.barcodeSvg) : null}${o.labels.receiptNo}: ${o.data.payment.receiptNo}</div>
  </div>`;
}

const footLine = (o: Options) => {
  const x = o.extras;
  return html`${o.labels.footer}${x ? html` · ${o.labels.verify} ${x.verifyUrl} · ${o.labels.printed}: ${x.printedAt}${x.credit ? html` · ${x.credit}` : null}` : null}`;
};

function a5(o: Options): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const s = d.student;
  const row = (k: string, v: string | SafeHtml | null) => (v ? html`<tr><td class="k">${k}</td><td>: ${v}</td></tr>` : null);
  return html`
<div class="sheet${o.extras ? " x" : ""}">
  <div class="head">
    ${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}
    <div>
      <div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div>
      <div class="meta">${schoolMeta(o)}</div>
    </div>
  </div>
  <div class="title">${l.title}</div>
  <div class="top">${o.extras ? html`<span></span>` : html`<span>${l.receiptNo}: <b>${d.payment.receiptNo}</b></span>`}<span>${l.date}: ${o.date}</span></div>
  ${codes(o)}
  <div class="who"><table>
    <tr><td class="k">${l.student}</td><td>: <span class="name">${bn ? s.nameBn : s.nameEn}</span></td></tr>
    ${row(l.studentId, s.studentCode)}
    ${row(l.session, html`${s.session} · ${l.classLine}`)}
    ${row(l.guardian, s.guardian ? `${s.guardian.name} (${s.guardian.phone})` : null)}
  </table></div>
  <table class="items">
    <tr><th class="sl">${l.sl}</th><th>${l.description}</th><th class="num">${l.amount}</th></tr>
    ${itemRows(o)}
  </table>
  <p class="words">${l.inWords}: <span>${o.words}</span></p>
  <p class="pay">${l.methodLabel}: ${l.method}${d.payment.trxId ? html` · ${l.trxId}: <b>${d.payment.trxId}</b>` : null}</p>
  ${d.payment.status === "VOID" ? html`<p class="void-note">${l.voidReason}: ${d.payment.voidReason ?? ""}</p><div class="void-stamp">${l.void}</div>` : null}
  ${o.extras
    ? html`<div class="bottom5">
    <div class="qr">${trusted(o.extras.qrSvg)}</div>
    <div class="line">${l.payerSign}</div>
    <div class="seal">${seal(o)}</div>
    <div>${prepared(o)}<div class="line">${l.preparedBy}</div></div>
  </div>`
    : html`<div class="sign">
    <span>${l.collectedBy}: ${bn ? d.payment.collectedBy.nameBn : d.payment.collectedBy.nameEn}</span>
    <span class="line">${l.signature}</span>
  </div>`}
  <p class="foot">${footLine(o)}</p>
</div>`;
}

/** One copy on the A4 sheet. */
function a4Copy(o: Options, which: string, long: boolean): SafeHtml {
  const { data: d, labels: l, bn } = o;
  const s = d.student;
  const x = o.extras;
  const kv = (k: string, v: string | SafeHtml | null) => (v ? html`<div><span class="k">${k}</span><span class="v">: ${v}</span></div>` : null);
  return html`
<div class="copy${long ? " long" : ""}">
  <div class="head">
    <div class="logo">${d.school.logo ? html`<img src="${d.school.logo}" alt="">` : null}</div>
    <div class="mid">
      <div class="school">${bn ? d.school.nameBn : d.school.nameEn}</div>
      <div class="meta">${schoolMeta(o)}</div>
    </div>
    <div></div>
  </div>
  ${codes(o, html`<div class="t">${l.title}</div><div class="which">${which}</div>`)}
  <div class="info">
    ${kv(l.student, bn ? s.nameBn : s.nameEn)}
    ${kv(l.receiptNo, d.payment.receiptNo)}
    ${kv(l.studentId, s.studentCode)}
    ${kv(l.date, o.date)}
    ${kv(l.session, html`${s.session} · ${l.classLine}`)}
    ${kv(l.methodLabel, d.payment.trxId ? `${l.method} · ${d.payment.trxId}` : l.method)}
    ${kv(l.guardian, s.guardian ? `${s.guardian.name} (${s.guardian.phone})` : null)}
    ${kv(l.preparedBy, bn ? d.payment.collectedBy.nameBn : d.payment.collectedBy.nameEn)}
  </div>
  <table class="items">
    <tr><th class="sl">${l.sl}</th><th>${l.description}</th><th class="num">${l.amount}</th></tr>
    ${itemRows(o)}
  </table>
  <p class="words">${l.inWords}: <span>${o.words}</span></p>
  ${d.payment.status === "VOID" ? html`<p class="void-note">${l.voidReason}: ${d.payment.voidReason ?? ""}</p><div class="void-stamp">${l.void}</div>` : null}
  <div class="bottom">
    <div class="qr">${x ? trusted(x.qrSvg) : null}</div>
    <div class="line">${l.payerSign}</div>
    <div class="seal">${seal(o)}</div>
    <div>${prepared(o)}<div class="line">${l.preparedBy}</div></div>
  </div>
  <p class="foot">${footLine(o)}</p>
</div>`;
}

/**
 * A long receipt doesn't fit half a page: each copy gets its own. Counted in table lines (every
 * fee line, plus "paid before" and the void note when shown); measured with a logo: 5 fit.
 */
export const A4_HALF_LINES = 5;

export function a4Lines(d: ReceiptData): number {
  const st = d.statement;
  return (st ? st.items.length + (Number(st.paidBefore) > 0 ? 1 : 0) : d.lines.length) + (d.payment.status === "VOID" ? 1 : 0);
}

function a4(o: Options): SafeHtml {
  const long = a4Lines(o.data) > A4_HALF_LINES;
  return html`${a4Copy(o, o.labels.studentCopy, long)}${long ? null : html`<div class="cut">${o.labels.cutHere}</div>`}${a4Copy(o, o.labels.officeCopy, long)}`;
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
  const css = BASE + (o.size === "a4" ? A4 : o.size === "a5" ? A5 : THERMAL);
  return html`<!doctype html>
<html lang="${o.bn ? "bn" : "en"}"><head><meta charset="utf-8"><style>${trusted(o.fontCss)}${trusted(css)}</style></head>
<body>${o.size === "a4" ? a4(o) : o.size === "a5" ? a5(o) : thermal(o)}</body></html>`.value;
}
