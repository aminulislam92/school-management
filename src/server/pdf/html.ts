// A tiny, safe HTML template for PDFs:
//   html`<p>${student.nameBn}</p>`   → every ${value} is escaped,
// so a name like  <script>…  or  "><img onerror=…>  prints as plain text.
// Pieces that are already HTML (another html`` result, an SVG we made) pass through
// unchanged — only those, never text from a form.

export class SafeHtml {
  constructor(readonly value: string) {}
  toString() {
    return this.value;
  }
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

type Value = SafeHtml | string | number | null | undefined | false | Value[];

function render(v: Value): string {
  if (v === null || v === undefined || v === false) return "";
  if (v instanceof SafeHtml) return v.value;
  if (Array.isArray(v)) return v.map(render).join("");
  return escapeHtml(String(v));
}

export function html(strings: TemplateStringsArray, ...values: Value[]): SafeHtml {
  let out = strings[0];
  values.forEach((v, i) => (out += render(v) + strings[i + 1]));
  return new SafeHtml(out);
}

/** For markup WE produced (an SVG from the QR library). Never for user text. */
export const trusted = (markup: string) => new SafeHtml(markup);
