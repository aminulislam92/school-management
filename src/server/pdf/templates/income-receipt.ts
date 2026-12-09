// A receipt for money received besides fees (T21.3): a grant, a donation, rent … — A5, one copy,
// the school's header, the receipt number and date, from whom, under which head (and grant), the
// amount in figures and in words, how it was paid, who received it, two signature lines and the
// platform's credit line. A VOID entry still prints, with a big stamp and the reason.
import "server-only";
import { html, trusted } from "../html";

export type IncomeReceiptLabels = {
  title: string; receiptNo: string; date: string; from: string; phone: string; address: string; head: string; grant: string;
  amount: string; inWords: string; method: string; note: string; receivedBy: string; giverSign: string; officeSign: string;
  void: string; voidReason: string; eiin: string; thanks: string;
};

type Options = {
  school: { name: string; address: string; eiin: string | null; phone: string | null; logo: string | null };
  receipt: { receiptNo: string; date: string; fromName: string; fromPhone: string | null; fromAddress: string | null; head: string; grant: string | null; amount: string; words: string; method: string; note: string | null; receivedBy: string | null; isVoid: boolean; voidReason: string | null };
  labels: IncomeReceiptLabels;
  fontCss: string;
  credit: string | null;
};

const CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
@page { size: A5 portrait; margin: 10mm 11mm; }
body { font-family: "Hind Siliguri", sans-serif; color: #111; font-size: 10pt; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { position: relative; min-height: 188mm; display: flex; flex-direction: column; }
.head { display: flex; gap: 3mm; align-items: center; border-bottom: 0.4mm solid #0b6b4b; padding-bottom: 2.5mm; }
.head img { width: 15mm; height: 15mm; object-fit: contain; }
.school { font-size: 14pt; font-weight: 700; color: #0b6b4b; line-height: 1.2; }
.meta { font-size: 8pt; color: #444; }
.title { margin: 4mm auto 0; font-weight: 700; font-size: 12pt; color: #0b6b4b; border: 0.3mm solid #0b6b4b; border-radius: 4mm; padding: 0.5mm 7mm; width: fit-content; }
.top { display: flex; justify-content: space-between; margin-top: 4mm; }
.top b { font-family: monospace; font-size: 10.5pt; }
table { width: 100%; border-collapse: collapse; margin-top: 4mm; }
td { padding: 1.6mm 2mm; border-bottom: 0.2mm solid #ddd; vertical-align: top; }
td.k { color: #555; width: 30mm; white-space: nowrap; }
.amount { font-size: 15pt; font-weight: 700; }
.thanks { margin-top: 5mm; text-align: center; color: #0b6b4b; }
.sign { margin-top: auto; display: flex; justify-content: space-between; gap: 10mm; padding-top: 16mm; font-size: 9pt; }
.sign div { flex: 1; border-top: 0.25mm solid #444; padding-top: 1mm; text-align: center; }
.by { text-align: center; font-size: 8.5pt; color: #333; }
.credit { margin-top: 3mm; text-align: center; font-size: 7pt; color: #777; }
.void-stamp { position: absolute; left: 50%; top: 42%; transform: translate(-50%, -50%) rotate(-24deg); border: 1mm solid #b91c1c; color: #b91c1c; font-weight: 700; font-size: 32pt; padding: 1mm 6mm; border-radius: 2mm; opacity: 0.55; }
.void-note { margin-top: 3mm; color: #b91c1c; }
`;

export function incomeReceiptHtml({ school, receipt: r, labels: L, fontCss, credit }: Options): string {
  const row = (k: string, v: string | null) => (v ? html`<tr><td class="k">${k}</td><td>${v}</td></tr>` : html``);
  return html`<!doctype html><html><head><meta charset="utf-8"><style>${trusted(fontCss)}${trusted(CSS)}</style></head><body>
<div class="sheet">
  <div class="head">
    ${school.logo ? html`<img src="${school.logo}" alt="">` : html``}
    <div><div class="school">${school.name}</div><div class="meta">${school.address}${school.eiin ? html` · ${L.eiin}: ${school.eiin}` : html``}${school.phone ? html` · ${school.phone}` : html``}</div></div>
  </div>
  <div class="title">${L.title}</div>
  <div class="top"><span>${L.receiptNo}: <b>${r.receiptNo}</b></span><span>${L.date}: ${r.date}</span></div>
  <table>
    ${row(L.from, r.fromName)}
    ${row(L.phone, r.fromPhone)}
    ${row(L.address, r.fromAddress)}
    ${row(L.head, r.head)}
    ${row(L.grant, r.grant)}
    <tr><td class="k">${L.amount}</td><td class="amount">${r.amount}</td></tr>
    ${row(L.inWords, r.words)}
    ${row(L.method, r.method)}
    ${row(L.note, r.note)}
  </table>
  ${r.isVoid ? html`<div class="void-stamp">${L.void}</div><p class="void-note">${L.voidReason}: ${r.voidReason ?? ""}</p>` : html`<p class="thanks">${L.thanks}</p>`}
  <div class="sign"><div>${L.giverSign}</div><div>${L.officeSign}${r.receivedBy ? html`<div class="by">${L.receivedBy}: ${r.receivedBy}</div>` : html``}</div></div>
  ${credit ? html`<p class="credit">${credit}</p>` : html``}
</div></body></html>`.toString();
}
