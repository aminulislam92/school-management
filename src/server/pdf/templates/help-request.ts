// A help request (T6.16) as an A4 record: the number, the school, who asked and when, the request,
// every answer in order, the status, and the check code (SHA-256 of the contents: a changed copy
// won't match the code shown on the page). Words from the caller; every value escaped.
import "server-only";
import type { HelpRecord } from "@/server/help/help-proof";
import { html } from "../html";

export type HelpPdfLabels = {
  title: string; number: string; school: string; requestedBy: string; createdAt: string; category: string; subject: string; phone: string; status: string;
  request: string; answers: string; none: string; platform: string; schoolSide: string; checkCode: string; checkHint: string; printedAt: string;
};

export function helpRequestHtml(o: { record: HelpRecord; code: string; fontCss: string; labels: HelpPdfLabels; when: (d: Date) => string; category: string; status: string; printedAt: Date }): string {
  const { record: r, labels: L } = o;
  const page = html`<!doctype html>
<html><head><meta charset="utf-8"><style>
${o.fontCss}
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Hind Siliguri", sans-serif; font-size: 10pt; color: #111; line-height: 1.45; }
h1 { font-size: 15pt; margin: 0 0 3mm; }
table.facts { width: 100%; border-collapse: collapse; margin-bottom: 4mm; }
table.facts th { width: 32%; text-align: left; font-weight: 600; background: #f3f3f3; }
table.facts th, table.facts td { border: 0.6pt solid #bbb; padding: 1.2mm 2mm; vertical-align: top; }
h2 { font-size: 11.5pt; margin: 5mm 0 2mm; border-bottom: 0.8pt solid #999; padding-bottom: 1mm; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; }
.answer { border: 0.6pt solid #ccc; border-radius: 1.5mm; padding: 2mm 3mm; margin-bottom: 2.5mm; break-inside: avoid; }
.answer.platform { background: #f2f7ff; border-color: #9bb8e6; }
.who { font-size: 8.5pt; color: #444; margin-bottom: 1mm; }
.code { margin-top: 6mm; padding: 2.5mm 3mm; border: 1pt dashed #555; break-inside: avoid; }
.code b { font-family: monospace; font-size: 12pt; letter-spacing: 0.5pt; }
.small { font-size: 8.5pt; color: #555; }
</style></head><body>
<h1>${L.title}</h1>
<table class="facts">
<tr><th>${L.number}</th><td><b>${r.number}</b></td></tr>
<tr><th>${L.school}</th><td>${r.school.nameBn} (${r.school.code})</td></tr>
<tr><th>${L.requestedBy}</th><td>${r.requestedBy}</td></tr>
<tr><th>${L.createdAt}</th><td>${o.when(r.createdAt)}</td></tr>
<tr><th>${L.category}</th><td>${o.category}</td></tr>
<tr><th>${L.subject}</th><td>${r.subject}</td></tr>
${r.contactPhone ? html`<tr><th>${L.phone}</th><td>${r.contactPhone}</td></tr>` : ""}
<tr><th>${L.status}</th><td>${o.status}</td></tr>
</table>
<h2>${L.request}</h2>
<div class="text">${r.body}</div>
<h2>${L.answers}</h2>
${r.replies.length === 0
  ? html`<p class="small">${L.none}</p>`
  : r.replies.map((x) => html`<div class="answer${x.fromPlatform ? " platform" : ""}"><div class="who">${x.fromPlatform ? L.platform : L.schoolSide} · ${x.author} · ${o.when(x.at)}</div><div class="text">${x.body}</div></div>`)}
<div class="code">${L.checkCode}: <b>${o.code}</b><div class="small">${L.checkHint}</div></div>
<p class="small">${L.printedAt}: ${o.when(o.printedAt)}</p>
</body></html>`;
  return page.value;
}
