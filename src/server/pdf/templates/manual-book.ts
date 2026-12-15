// One book of the user manual (T24.8) as an A4 PDF to print and keep beside the computer: a cover
// line, the contents, then every chapter on its own page — headings, numbered steps in circles,
// notes in a box. Built from markdown.ts's blocks, so nothing in a chapter becomes HTML: every
// word is escaped. Pictures are left out (a PDF may load nothing; the "show me" tours stay online).
import "server-only";
import type { Block, Inline } from "@/server/manual/markdown";
import { html, type SafeHtml } from "../html";

export type ManualPdfChapter = { title: string; blocks: Block[] };
export type ManualPdfLabels = { contents: string; printedAt: string };

const inline = (v: Inline[]): SafeHtml[] =>
  v.map((x) => (x.t === "b" ? html`<b>${x.v}</b>` : x.t === "code" ? html`<code>${x.v}</code>` : html`${x.v}`));

/** Step numbers as the page shows them: Bangla digits in a Bangla book. */
const stepNo = (n: number, bn: boolean) => (bn ? n.toLocaleString("bn-BD") : String(n));

function block(b: Block, bn: boolean): SafeHtml | string {
  switch (b.t) {
    case "h2": return html`<h3>${inline(b.v)}</h3>`;
    case "h3": return html`<h4>${inline(b.v)}</h4>`;
    case "p": return html`<p>${inline(b.v)}</p>`;
    case "ul": return html`<ul>${b.items.map((x) => html`<li>${inline(x)}</li>`)}</ul>`;
    case "ol": return html`<ol class="steps">${b.items.map((x, j) => html`<li><span class="n">${stepNo(j + 1, bn)}</span><span>${inline(x)}</span></li>`)}</ol>`;
    case "note": return html`<p class="note">${inline(b.v)}</p>`;
    case "img":
    case "video": return "";
  }
}

export function manualBookHtml(o: { name: string; about: string; school: string | null; chapters: ManualPdfChapter[]; fontCss: string; labels: ManualPdfLabels; printedOn: string; bn: boolean }): string {
  const page = html`<!doctype html>
<html><head><meta charset="utf-8"><style>
${o.fontCss}
@page { size: A4; margin: 16mm 16mm 18mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Hind Siliguri", sans-serif; font-size: 11pt; color: #111; line-height: 1.6; }
.cover { border-bottom: 1.2pt solid #333; padding-bottom: 4mm; margin-bottom: 6mm; }
.cover h1 { font-size: 20pt; margin: 0 0 1mm; }
.cover p { margin: 0; color: #444; }
.toc { margin: 0; padding-left: 6mm; }
.toc li { margin: 1mm 0; }
section.chapter { break-before: page; }
section.chapter h2 { font-size: 15pt; margin: 0 0 3mm; padding-bottom: 1.5mm; border-bottom: 0.8pt solid #999; }
h3 { font-size: 12.5pt; margin: 5mm 0 2mm; break-after: avoid; }
h4 { font-size: 11.5pt; margin: 4mm 0 1.5mm; break-after: avoid; }
p { margin: 0 0 2.5mm; }
ul { margin: 0 0 3mm; padding-left: 6mm; }
li { margin: 0.8mm 0; }
ol.steps { list-style: none; margin: 0 0 3mm; padding: 0; }
ol.steps li { display: flex; gap: 3mm; margin: 0 0 2mm; break-inside: avoid; }
ol.steps .n { flex: none; width: 6.5mm; height: 6.5mm; border-radius: 50%; background: #1f2937; color: #fff; font-size: 9pt; font-weight: 600; display: flex; align-items: center; justify-content: center; margin-top: 0.6mm; }
.note { border: 0.8pt solid #d4a514; background: #fff8e1; border-radius: 2mm; padding: 2.5mm 3.5mm; break-inside: avoid; }
code { font-family: monospace; font-size: 9.5pt; background: #f2f2f2; padding: 0 1mm; border-radius: 1mm; }
.small { font-size: 9pt; color: #555; }
</style></head><body>
<div class="cover">
<h1>${o.name}</h1>
<p>${o.about}</p>
${o.school ? html`<p><b>${o.school}</b></p>` : ""}
<p class="small">${o.labels.printedAt}: ${o.printedOn}</p>
</div>
<h3>${o.labels.contents}</h3>
<ol class="toc">${o.chapters.map((c) => html`<li>${c.title}</li>`)}</ol>
${o.chapters.map((c, i) => html`<section class="chapter"><h2>${stepNo(i + 1, o.bn)}. ${c.title}</h2>${c.blocks.map((b) => block(b, o.bn))}</section>`)}
</body></html>`;
  return page.value;
}
