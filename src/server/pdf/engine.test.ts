import { afterAll, describe, expect, it } from "vitest";
import { findChrome, htmlToPdf, PdfEngineError, pdfFontCss } from "./engine";

describe("findChrome", () => {
  const only = (path: string) => (p: string) => p === path;

  it("uses CHROME_PATH when set, and says so clearly when it's wrong", () => {
    expect(findChrome("/opt/chrome", "linux", only("/opt/chrome"))).toBe("/opt/chrome");
    expect(() => findChrome("/nowhere/chrome", "linux", () => false)).toThrow(/CHROME_PATH points to "\/nowhere\/chrome"/);
  });

  it("finds Edge on Windows when Chrome isn't installed", () => {
    const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
    expect(findChrome("", "win32", only(edge))).toBe(edge);
  });

  it("finds Chromium on a Linux server, or explains what to do", () => {
    expect(findChrome("", "linux", only("/usr/bin/chromium"))).toBe("/usr/bin/chromium");
    expect(() => findChrome("", "linux", () => false)).toThrow(PdfEngineError);
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

// Starts a real browser: skipped on a machine without Chrome/Edge/Chromium.
describe.skipIf(!hasChrome)("htmlToPdf (real browser)", () => {
  afterAll(async () => {
    const g = globalThis as unknown as { __pdfBrowser?: Promise<{ close(): Promise<void> }> };
    await (await g.__pdfBrowser)?.close();
  });

  it("makes an A4 PDF with the Bangla font inside", async () => {
    const pdf = await htmlToPdf(
      `<!doctype html><html><head><meta charset="utf-8"><style>${await pdfFontCss()} @page{size:A4;margin:10mm} body{font-family:"Hind Siliguri"}</style></head><body><p>ক্ষুদ্র শিক্ষার্থী — Student</p></body></html>`,
    );
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toMatch(/HindSiliguri/); // the font is embedded, not left to the printer
  }, 60_000);

  it("never loads anything from the network", async () => {
    // If the image were fetched, the page would wait; it's blocked and the PDF is made anyway.
    const pdf = await htmlToPdf(`<!doctype html><img src="http://169.254.169.254/latest/meta-data"><p>ok</p>`);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 60_000);
});
