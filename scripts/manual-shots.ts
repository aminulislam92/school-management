// npm run manual:shots — the user manual's practice screens (T24.2). For every chapter with a
// "দেখিয়ে দিন" tour and a demo role, a browser logs in to a DEMO school as that role, opens the
// chapter's page, takes a picture of it and measures where each tour step's part is. Saved as
//   public/manual/shots/<chapter>.jpg   the page (1280 wide, as tall as the parts need)
//   public/manual/shots/<chapter>.json  { width, height, steps: [{ target, box: {x,y,w,h} | null }] }
// The chapter page then shows a "practice" screen (manual-mock.tsx): the picture, one step at a
// time, and the reader presses the right place on it (shots.ts reads these; nothing until they exist).
//
//   npm run manual:shots                                  every chapter, on https://test.edu.diverceit.com
//   npm run manual:shots -- --site http://demo.localhost:3000
//   npm run manual:shots -- --only fee-collect,attendance
//
// Like manual:videos: only a demo school (its login page must offer the one-click logins), the
// Chrome or Edge already on this computer, nothing saved on the site (it only looks).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { parseChapter, type Chapter } from "../src/server/manual/markdown";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const SITE = (arg("site") ?? "https://test.edu.diverceit.com").replace(/\/+$/, "");
const ONLY = arg("only")?.split(",").map((s) => s.trim()).filter(Boolean);
const OUT = path.join(process.cwd(), "public/manual/shots");
const DIR = path.join(process.cwd(), "src/content/manual/bn");
const WIDTH = 1280;
const VIEW = { width: WIDTH, height: 800 };
const MAX_HEIGHT = 2400; // a very long page: only its top part (the parts are near the top anyway)

class Stop extends Error {}

/** Pages that show their parts only with some data: how to open them (found before the picture). */
const PREPARE: Record<string, (page: Page) => Promise<string>> = {
  // the fee page shows the dues only for a student: one who owes something
  "fee-collect": async (page) => {
    await page.goto(`${SITE}/admin/fees/collect?q=20`, { waitUntil: "networkidle" });
    for (const row of await page.locator("#matches tbody tr").all()) {
      if ((await row.locator("td").last().getAttribute("class"))?.includes("font-medium")) {
        const code = (await row.locator("td").nth(1).innerText()).trim();
        return `/admin/fees/collect?q=${encodeURIComponent(code)}`;
      }
    }
    throw new Stop("বকেয়া আছে এমন কোনো শিক্ষার্থী পাওয়া যায়নি।");
  },
};

async function launch() {
  for (const channel of ["chrome", "msedge"] as const) {
    try {
      return await chromium.launch({ channel, headless: true, args: ["--force-device-scale-factor=1"] });
    } catch {
      // the next one
    }
  }
  throw new Stop("Chrome বা Edge পাওয়া যায়নি। কম্পিউটারে Google Chrome ইনস্টল করে আবার চালান।");
}

/** One logged-in browser per demo role, kept for every chapter of that role. */
const sessions = new Map<string, BrowserContext>();
async function sessionFor(browser: Browser, role: string) {
  const kept = sessions.get(role);
  if (kept) return kept;
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, locale: "bn-BD" });
  const page = await context.newPage();
  await page.goto(`${SITE}/login`, { waitUntil: "domcontentloaded" });
  const button = page.locator(`#demo-logins button[data-role="${role}"]`);
  if (!(await button.count())) {
    await context.close();
    throw new Stop(`${SITE} ডেমো স্কুল নয় (লগইন পাতায় ডেমোর এক-ক্লিক লগইন নেই)। শুধু ডেমো স্কুলে ছবি তোলা হয়।`);
  }
  await button.click();
  // logged in (left the login page), or the login form said why not (e.g. "student login is off")
  const refused = page.locator('[role="alert"]').filter({ hasText: /\S/ });
  const quiet = () => undefined; // the one that loses the race fails later: nothing to report
  await Promise.race([
    page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 }).catch(quiet),
    refused.first().waitFor({ timeout: 30_000 }).catch(quiet),
  ]);
  if (page.url().includes("/login")) {
    const why = (await refused.first().innerText().catch(() => "")).trim();
    await context.close();
    throw new Error(`${role} হিসেবে লগইন হয়নি${why ? `: ${why}` : ""}`);
  }
  await page.close();
  sessions.set(role, context);
  return context;
}

type Box = { x: number; y: number; w: number; h: number };

async function shoot(browser: Browser, c: Chapter) {
  const context = await sessionFor(browser, c.demo!);
  const page = await context.newPage();
  try {
    const url = PREPARE[c.slug] ? await PREPARE[c.slug](page) : c.page!;
    await page.goto(`${SITE}${url}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800); // late pictures and fonts
    // where each step's part is, in page pixels (null: not on the page as it opens)
    const boxes = await page.evaluate((ids: string[]) => {
      window.scrollTo(0, 0);
      return ids.map((id) => {
        const el = document.getElementById(id);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width + r.height === 0) return null;
        return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) };
      });
    }, c.tour.map((s) => s.target));
    const found = boxes.filter((b): b is Box => b !== null);
    if (!found.length) throw new Stop("পাতায় ট্যুরের কোনো অংশ পাওয়া যায়নি।");
    const bottom = Math.max(VIEW.height, ...found.map((b) => b.y + b.h + 60));
    const height = Math.min(MAX_HEIGHT, bottom);
    const steps = c.tour.map((s, i) => {
      const b = boxes[i];
      return { target: s.target, box: b && b.y + b.h <= height ? b : null };
    });
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: path.join(OUT, `${c.slug}.jpg`), type: "jpeg", quality: 78, fullPage: true, clip: { x: 0, y: 0, width: WIDTH, height } });
    writeFileSync(path.join(OUT, `${c.slug}.json`), JSON.stringify({ width: WIDTH, height, steps }, null, 1) + "\n");
    return steps.filter((s) => s.box).length;
  } finally {
    await page.close();
  }
}

async function main() {
  const chapters = readdirSync(DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseChapter(f.slice(0, -3), readFileSync(path.join(DIR, f), "utf8")))
    .filter((c) => c.page && c.demo && c.tour.length && (!ONLY || ONLY.includes(c.slug)))
    .sort((a, b) => a.slug.localeCompare(b.slug));
  if (!chapters.length) throw new Stop("ছবি তোলার মতো কোনো অধ্যায় নেই (--only-এর নাম দেখুন)।");
  console.log(`ডেমো স্কুল: ${SITE} · ${chapters.length}টি অধ্যায়`);
  const browser = await launch();
  let failed = 0;
  try {
    for (const c of chapters) {
      process.stdout.write(`• ${c.title} (${c.slug}) … `);
      try {
        const n = await shoot(browser, c);
        console.log(`✓ ${n}/${c.tour.length} ধাপ`);
      } catch (e) {
        failed++;
        if (e instanceof Stop && /ডেমো স্কুল নয়/.test(e.message)) throw e;
        console.log(`✗ ${e instanceof Stop ? e.message : (e as Error).message}`);
      }
    }
  } finally {
    await browser.close();
  }
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Stop ? e.message : e}`);
  process.exitCode = 1;
});
