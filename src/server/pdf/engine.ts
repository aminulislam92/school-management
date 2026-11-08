// HTML → PDF with a real browser engine (Chromium), because only a browser shapes
// Bangla correctly (ক্ষ, ্র, ি before the letter ...). Every PDF in the app — ID cards,
// admit cards, marksheets, receipts — is an HTML page turned into PDF here.
//
// Which browser:
//   CHROME_PATH in .env, or else the first one found:
//   Windows: Chrome or Edge (already on almost every PC) · Linux/VPS: chromium / google-chrome
// One browser stays open and is reused (starting it takes ~1 s); each PDF gets a
// fresh tab that is closed afterwards. At most 2 PDFs are made at the same time.
//
// Safety: the page may not load anything from the network — pictures and fonts are
// put inside the HTML as data: URLs — so a PDF can never fetch a URL someone typed.
import "server-only";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";

const CANDIDATES: Record<string, string[]> = {
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    `${process.env.LOCALAPPDATA ?? ""}\\Google\\Chrome\\Application\\chrome.exe`,
  ],
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Chromium.app/Contents/MacOS/Chromium"],
  linux: ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"],
};

export class PdfEngineError extends Error {}

export function findChrome(env = process.env.CHROME_PATH, platform: string = process.platform, exists: (path: string) => boolean = existsSync): string {
  if (env) {
    if (!exists(env)) throw new PdfEngineError(`CHROME_PATH points to "${env}", but nothing is there.`);
    return env;
  }
  const found = (CANDIDATES[platform] ?? CANDIDATES.linux).find((p) => p && exists(p));
  if (!found) throw new PdfEngineError("No Chrome/Edge/Chromium found for making PDFs. Install one, or set CHROME_PATH in .env.");
  return found;
}

// Survives hot reload in development (otherwise every save would start another browser).
const g = globalThis as unknown as { __pdfBrowser?: Promise<Browser> };

function browser(): Promise<Browser> {
  if (!g.__pdfBrowser) {
    g.__pdfBrowser = puppeteer
      .launch({
        executablePath: findChrome(),
        headless: true,
        args: [
          "--disable-dev-shm-usage", // small /dev/shm in Docker
          "--font-render-hinting=none", // same letter shapes on every server
          // Chromium refuses to run as root without this; inside our container the
          // pages only ever see our own HTML with the network switched off.
          ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
        ],
      })
      .then((b) => {
        b.on("disconnected", () => (g.__pdfBrowser = undefined)); // crashed or closed: start again next time
        return b;
      })
      .catch((e) => {
        g.__pdfBrowser = undefined;
        throw e;
      });
  }
  return g.__pdfBrowser;
}

/**
 * Close the shared browser (tests, shutdown). A busy Windows machine can take a long time to
 * close Chrome — or never answer: after `waitMs` its process is ended instead.
 */
export async function closePdfBrowser(waitMs = 5_000) {
  const b = await g.__pdfBrowser?.catch(() => undefined);
  g.__pdfBrowser = undefined;
  if (!b) return;
  const closed = await Promise.race([b.close().then(() => true, () => false), new Promise<false>((r) => setTimeout(() => r(false), waitMs))]);
  if (!closed) b.process()?.kill("SIGKILL");
}

// A simple queue: at most 2 tabs at once, so 30 people clicking "print" don't eat the server's memory.
let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/**
 * `rollWidth`: a receipt-printer roll ("80mm"): one page exactly as long as the content,
 * so the printer doesn't feed blank paper. Without it, the page size and margins come from
 * the HTML's own @page rule.
 */
export type PdfOptions = { landscape?: boolean; rollWidth?: string };

export function htmlToPdf(html: string, { landscape = false, rollWidth }: PdfOptions = {}): Promise<Buffer> {
  return slot(async () => {
    const page = await (await browser()).newPage();
    try {
      page.setDefaultTimeout(30_000);
      await page.setRequestInterception(true);
      page.on("request", (req) => (req.url().startsWith("data:") ? req.continue() : req.abort()));
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready); // wait for the Bangla font before printing
      if (rollWidth) {
        // The HTML sets its body to the roll's width; cut the page right after the content.
        const height = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
        return Buffer.from(await page.pdf({ printBackground: true, width: rollWidth, height: `${height + 4}px`, margin: { top: 0, right: 0, bottom: 0, left: 0 } }));
      }
      const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true, landscape });
      return Buffer.from(pdf);
    } finally {
      await page.close().catch(() => {});
    }
  });
}

// ── Fonts ──────────────────────────────────────────────────────────────

const FONT_DIR = path.join(process.cwd(), "src/server/pdf/fonts");
const BENGALI = "U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0-1CF7,U+200C-200D,U+20B9,U+25CC,U+A8F1";
let fontCss: Promise<string> | undefined;

/** @font-face rules for Hind Siliguri (the app's font), with the font files inside. */
export function pdfFontCss(): Promise<string> {
  fontCss ??= (async () => {
    const rules: string[] = [];
    for (const weight of [400, 600, 700]) {
      for (const subset of ["latin", "bengali"] as const) {
        const data = await readFile(path.join(FONT_DIR, `hind-siliguri-${subset}-${weight}-normal.woff2`));
        rules.push(
          `@font-face{font-family:"Hind Siliguri";font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${data.toString("base64")}) format("woff2");${subset === "bengali" ? `unicode-range:${BENGALI};` : ""}}`,
        );
      }
    }
    return rules.join("\n");
  })().catch((e) => {
    fontCss = undefined;
    throw e;
  });
  return fontCss;
}
