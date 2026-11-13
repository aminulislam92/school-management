// Codes for printing, as SVG made of filled squares/bars (not strokes: some PDF viewers and
// printer drivers draw thin strokes as hairlines, which no scanner can read).
//
// A Code 128 barcode as SVG, for printing (the ID card's student code). A USB barcode scanner
// reads it and types the code + Enter into whatever box has the cursor — the student list or
// the fee collection search finds the student by that code.
// Bars come from jsbarcode's encoder ("1101001…", one character per module); the drawing is ours.
import "server-only";
import QRCode from "qrcode";
import { CODE128 } from "jsbarcode/bin/barcodes/CODE128";

/** Light space a scanner needs on each side, in modules (the standard asks for 10). */
const QUIET = 10;
/**
 * Each bar is drawn this much (in modules) thinner than the code says: ink spreads on paper,
 * so printed bars grow and the white gaps between them shrink until a scanner can't tell them
 * apart ("bar width reduction", usual in barcode printing).
 */
const INK_SPREAD = 0.35; // ~0.1 mm at 0.3 mm bars: still read when the printer spreads 0.1 mm a side (tested)

/**
 * What the ID card's barcode holds: the student code without its dash ("2026-0903" → "20260903").
 * Digits only fit Code 128's compact digit set (two digits per symbol): about a third fewer bars,
 * so each bar is wider on the same small card and easier to read. The student search reads
 * "20260903" as the student code again (`interpretSearch`).
 */
export const barcodeText = (studentCode: string) => (/^\d{4}-\d+$/.test(studentCode) ? studentCode.replace("-", "") : studentCode);

/**
 * @param maxWidthMm the room on the card; the bars are made as wide as fits, but never thinner
 *   than 0.19 mm (cheap scanners miss thinner ones) nor wider than 0.33 mm.
 * @returns null when the text can't be a Code 128 barcode (Bangla digits, other scripts)
 */
export function code128Svg(text: string, { heightMm, maxWidthMm }: { heightMm: number; maxWidthMm: number }): { svg: string; widthMm: number } | null {
  const code = new CODE128(text, {});
  if (!text || !code.valid()) return null;
  const bits = code.encode().data;
  const modules = bits.length + QUIET * 2;
  const moduleMm = Math.min(0.33, Math.max(0.19, maxWidthMm / modules));
  const widthMm = +(modules * moduleMm).toFixed(2);
  // one <rect> per run of 1s
  const rects: string[] = [];
  for (let i = 0; i < bits.length; ) {
    if (bits[i] !== "1") {
      i++;
      continue;
    }
    let j = i;
    while (bits[j] === "1") j++;
    rects.push(`<rect x="${+(i + QUIET + INK_SPREAD / 2).toFixed(3)}" y="0" width="${+(j - i - INK_SPREAD).toFixed(3)}" height="1"/>`);
    i = j;
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${modules} 1" preserveAspectRatio="none" ` +
    `width="${widthMm}mm" height="${heightMm}mm" shape-rendering="crispEdges" fill="#000">${rects.join("")}</svg>`;
  return { svg, widthMm };
}

/** Tests: the bars as 0/1, without the quiet zones. */
export const code128Bits = (text: string) => new CODE128(text, {}).encode().data;

/** A QR code as SVG: one filled rect per run of dark modules in a row, with a 2-module light margin. */
export function qrSvg(text: string): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const dark = qr.modules.data;
  const M = 2;
  const rects: string[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; ) {
      if (!dark[y * n + x]) {
        x++;
        continue;
      }
      let e = x;
      while (e < n && dark[y * n + e]) e++;
      rects.push(`<rect x="${x + M}" y="${y + M}" width="${e - x}" height="1"/>`);
      x = e;
    }
  }
  const size = n + M * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><g fill="#000">${rects.join("")}</g></svg>`;
}
