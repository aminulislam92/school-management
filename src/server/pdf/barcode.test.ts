import { describe, expect, it } from "vitest";
import { barcodeText, code128Bits, code128Svg } from "./barcode";

describe("Code 128 barcode", () => {
  it("the standard start/stop patterns and checksum (a reference value)", () => {
    const bits = code128Bits("2026-0001");
    expect(bits.startsWith("11010011100")).toBe(true); // start C: digits two at a time
    expect(bits.endsWith("1100011101011")).toBe(true); // stop
    expect(bits).toHaveLength(112);
  });

  it("fits the room: thin bars for long codes, never thinner than 0.19 mm", () => {
    const short = code128Svg("2026-0001", { heightMm: 7, maxWidthMm: 30 })!;
    expect(short.widthMm).toBeLessThanOrEqual(30);
    expect(short.svg).toContain('viewBox="0 0 132 1"');
    expect(short.svg).toContain('height="7mm"');
    const wide = code128Svg("2026-0001", { heightMm: 7, maxWidthMm: 100 })!;
    expect(wide.widthMm).toBeCloseTo(132 * 0.33, 1);
    const tight = code128Svg("2026-0001", { heightMm: 7, maxWidthMm: 10 })!;
    expect(tight.widthMm).toBeCloseTo(132 * 0.19, 1);
  });

  it("the ID card holds the code without its dash: a third fewer bars, so wider ones", () => {
    expect(barcodeText("2026-0903")).toBe("20260903");
    expect(barcodeText("ABC-1")).toBe("ABC-1");
    expect(code128Bits("20260903")).toHaveLength(79); // start C, 4 digit pairs, check, stop
    const svg = code128Svg("20260903", { heightMm: 7, maxWidthMm: 30 })!;
    expect(svg.widthMm).toBeCloseTo(30, 0); // 99 modules of 0.30 mm (was 0.23 with the dash)
    expect(svg.svg).toContain('<rect x="10.175" y="0" width="1.65" height="1"/>'); // bars drawn thinner for ink spread
  });

  it("no barcode for text Code 128 can't hold", () => {
    expect(code128Svg("২০২৬-০০০১", { heightMm: 7, maxWidthMm: 30 })).toBeNull();
    expect(code128Svg("", { heightMm: 7, maxWidthMm: 30 })).toBeNull();
  });
});

describe("QR code", () => {
  it("filled squares, no strokes; a light margin around", async () => {
    const { qrSvg } = await import("./barcode");
    const svg = qrSvg("https://demo.example.com/admin/students/7");
    expect(svg).not.toContain("stroke");
    expect(svg).toMatch(/viewBox="0 0 (\d+) \1"/);
    expect(svg).toContain('<rect x="2" y="2" width="7" height="1"/>'); // the top-left finder's first row
  });
});
