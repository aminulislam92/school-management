// Book labels (T16.8), no database: the sticker sheets we print on and which copies a print takes.
// Both are A4 sheets sold in Bangladesh: 24 labels (3 × 8, 70 × 37 mm) and 65 small ones
// (5 × 13, 38.1 × 21.2 mm). `skip` leaves the first labels of a half-used sheet empty.
import { expandAccessions } from "./book-schema";

export const LABEL_LAYOUTS = {
  "24": { cols: 3, rows: 8, wMm: 70, hMm: 37, top: 0.5, left: 0, gapX: 0, gapY: 0 },
  "65": { cols: 5, rows: 13, wMm: 38.1, hMm: 21.2, top: 10.7, left: 4.75, gapX: 2.5, gapY: 0 },
} as const;
export type LabelLayout = keyof typeof LABEL_LAYOUTS;
export const isLabelLayout = (v: string): v is LabelLayout => Object.hasOwn(LABEL_LAYOUTS, v);
export const perSheet = (l: LabelLayout) => LABEL_LAYOUTS[l].cols * LABEL_LAYOUTS[l].rows;

/** At most this many labels in one PDF. */
export const MAX_LABELS = 1000;

/** Which copies: one book's, a list / ranges of accession numbers, or every copy (with "new only", the unprinted). */
export type LabelWhich = { bookId: number } | { accessions: string[] } | { all: true };
export type LabelRequest = { which: LabelWhich; onlyNew: boolean; layout: LabelLayout; skip: number };

/**
 * The print link → the request; null when it names nothing usable. `book` wins over `copies`
 * ("101-150, 160"); neither → every copy, which needs `new=1` (only those not labelled yet).
 */
export function parseLabelRequest(get: (k: string) => string | null): LabelRequest | null {
  const layoutRaw = get("layout") ?? "24";
  const layout: LabelLayout = isLabelLayout(layoutRaw) ? layoutRaw : "24";
  const skipN = Number(get("skip") ?? "0");
  const skip = Number.isInteger(skipN) && skipN > 0 ? Math.min(skipN, perSheet(layout) - 1) : 0;
  const onlyNew = get("new") === "1";
  const book = Number(get("book"));
  if (Number.isInteger(book) && book > 0) return { which: { bookId: book }, onlyNew, layout, skip };
  const copies = (get("copies") ?? "").trim();
  if (copies) {
    const list = expandAccessions(copies, MAX_LABELS);
    return list && list.length ? { which: { accessions: list }, onlyNew, layout, skip } : null;
  }
  return onlyNew ? { which: { all: true }, onlyNew, layout, skip } : null;
}

/** The labels in sheet order with `skip` empty places first, cut into sheets. */
export function labelSheets<T>(labels: readonly T[], layout: LabelLayout, skip: number): (T | null)[][] {
  const all: (T | null)[] = [...Array<null>(skip).fill(null), ...labels];
  const n = perSheet(layout);
  const sheets: (T | null)[][] = [];
  for (let i = 0; i < all.length; i += n) sheets.push(all.slice(i, i + n));
  return sheets;
}
