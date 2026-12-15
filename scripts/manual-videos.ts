// npm run manual:videos — the user manual's short videos (T24.8), made by a browser that does the
// work itself in a DEMO school while captions in Bangla say what is happening and the part being
// used is ringed. Each video is saved to public/manual/videos/<name>.webm; a chapter line
// ![ভিডিও: …](/manual/videos/<name>.webm) shows it (markdown.ts; left out until the file exists).
//
//   npm run manual:videos                                   all four, on https://test.edu.diverceit.com
//   npm run manual:videos -- --site http://demo.localhost:3000
//   npm run manual:videos -- --only fee-collect,attendance
//   npm run manual:videos -- --show                         watch the browser while it records
//   npm run manual:videos -- --show --at 1920,0             …on a second screen (its top-left corner)
// The video is the page itself, not the screen: without --show nothing opens and it is the same.
//
// Safety: it refuses any site that is not a demo school (the login page must offer the demo's
// one-click logins). What it saves there (a new student, a receipt, attendance, marks) is the demo
// school's own, and the demo's reset puts it back; a demo school sends no real SMS or payments.
// It uses the Chrome or Edge already on this computer (playwright-core: nothing to download).
import { mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright-core";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const SITE = (arg("site") ?? "https://test.edu.diverceit.com").replace(/\/+$/, "");
const ONLY = arg("only")?.split(",").map((s) => s.trim()).filter(Boolean);
const SHOW = args.includes("--show");
const AT = arg("at")?.match(/^-?\d+,-?\d+$/)?.[0]; // where the shown window opens: "x,y"
const OUT = path.join(process.cwd(), "public/manual/videos");
const TMP = path.join(OUT, ".recording");
const SIZE = { width: 1280, height: 720 };

/** A step that cannot go on: the video is thrown away and the reason told. */
class Stop extends Error {}

// ── what is drawn on the page: a caption bar, a ring round the part in use, a mouse pointer ──
// (put in every page before its own scripts, so it survives navigation)
const OVERLAY = `(() => {
  if (window.__mv) return;
  const css = document.createElement("style");
  css.textContent = \`
    #mv-cap { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); max-width: 1000px; z-index: 2147483646;
      background: rgba(17,24,39,.92); color: #fff; font: 600 24px/1.45 "Hind Siliguri","Noto Sans Bengali",sans-serif;
      padding: 12px 22px; border-radius: 14px; box-shadow: 0 6px 24px rgba(0,0,0,.3); text-align: center; transition: opacity .25s; pointer-events: none; }
    #mv-cap:empty { opacity: 0; }
    #mv-dot { position: fixed; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; z-index: 2147483647; pointer-events: none;
      background: rgba(245,158,11,.35); border: 2px solid #f59e0b; transition: transform .12s; left: -50px; top: -50px; }
    #mv-dot.down { transform: scale(.7); background: rgba(245,158,11,.7); }
    .mv-ring { outline: 4px solid #f59e0b !important; outline-offset: 4px !important; border-radius: 6px; }\`;
  const boot = () => {
    document.head.appendChild(css);
    const cap = document.createElement("div"); cap.id = "mv-cap"; document.body.appendChild(cap);
    const dot = document.createElement("div"); dot.id = "mv-dot"; document.body.appendChild(dot);
    addEventListener("mousemove", (e) => { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; }, true);
    addEventListener("mousedown", () => dot.classList.add("down"), true);
    addEventListener("mouseup", () => dot.classList.remove("down"), true);
    window.__mv = {
      say: (t) => { cap.textContent = t; },
      ring: (el) => { document.querySelectorAll(".mv-ring").forEach((x) => x.classList.remove("mv-ring")); if (el) el.classList.add("mv-ring"); },
    };
  };
  if (document.body) boot(); else addEventListener("DOMContentLoaded", boot);
})();`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Show a caption and leave it on screen long enough to read (about 14 letters a second). */
async function say(page: Page, text: string, min = 1800) {
  await page.waitForFunction(() => !!(window as unknown as { __mv?: unknown }).__mv, null, { timeout: 10_000 });
  await page.evaluate((t) => (window as unknown as { __mv: { say: (t: string) => void } }).__mv.say(t), text);
  await wait(Math.max(min, text.length * 70));
}

/** Ring a part of the page (or none) and bring it into view. */
async function ring(page: Page, target: Locator | null) {
  if (target) {
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await target.evaluate((el) => (window as unknown as { __mv: { ring: (e: Element) => void } }).__mv.ring(el));
  } else {
    await page.evaluate(() => (window as unknown as { __mv: { ring: (e: null) => void } }).__mv.ring(null));
  }
}

/** Must be there: otherwise this video can't be made. */
async function need(target: Locator, why: string, timeout = 15_000) {
  try {
    await target.first().waitFor({ state: "visible", timeout });
  } catch {
    throw new Stop(why);
  }
  return target.first();
}

/** Move the pointer there like a hand would, then click. */
async function press(page: Page, target: Locator) {
  // to the middle of the screen: at the bottom edge the caption bar would sit over it
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await wait(300);
  const box = await target.boundingBox();
  if (!box) throw new Stop("একটা বোতাম পাতায় দেখা যাচ্ছে না।");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y, { steps: 18 });
  await wait(350);
  await page.mouse.down();
  await wait(90);
  await page.mouse.up();
  await wait(500);
}

/** Click into a box and type at a person's pace (Bangla too). */
async function typeInto(page: Page, target: Locator, text: string) {
  await ring(page, target);
  await press(page, target);
  await target.fill("");
  await page.keyboard.type(text, { delay: 85 });
  await wait(400);
}

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");

// ── logging in (not recorded): the demo's one-click login for a role ──

async function loginState(browser: Browser, role: string) {
  const context = await browser.newContext({ viewport: SIZE, locale: "bn-BD" });
  const page = await context.newPage();
  await page.goto(`${SITE}/login`, { waitUntil: "domcontentloaded" });
  const button = page.locator(`#demo-logins button[data-role="${role}"]`);
  if (!(await button.count())) {
    await context.close();
    throw new Stop(`${SITE} ডেমো স্কুল নয় (লগইন পাতায় ডেমোর এক-ক্লিক লগইন নেই)। শুধু ডেমো স্কুলে ভিডিও বানানো হয়।`);
  }
  await button.click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 });
  return { context, page };
}

// ── the four videos ──

type Video = { name: string; title: string; role: string; prepare?: (page: Page) => Promise<Record<string, string>>; run: (page: Page, data: Record<string, string>) => Promise<void> };

const VIDEOS: Video[] = [
  {
    name: "fee-collect",
    title: "ফি আদায়",
    role: "ACCOUNTANT",
    // before recording: a student who owes something, found the way the office would
    prepare: async (page) => {
      await page.goto(`${SITE}/admin/fees/collect?q=20`, { waitUntil: "domcontentloaded" });
      const rows = page.locator("#matches tbody tr");
      await need(rows, "ফি আদায়ের পাতায় কোনো শিক্ষার্থী পাওয়া যায়নি। ডেমো স্কুলে ডেমো ডাটা আছে কিনা দেখুন।");
      for (const row of await rows.all()) {
        const due = row.locator("td").last();
        if ((await due.getAttribute("class"))?.includes("font-medium")) {
          return { code: (await row.locator("td").nth(1).innerText()).trim() };
        }
      }
      throw new Stop("বকেয়া আছে এমন কোনো শিক্ষার্থী পাওয়া যায়নি।");
    },
    run: async (page, { code }) => {
      await page.goto(`${SITE}/admin/fees/collect`, { waitUntil: "domcontentloaded" });
      await say(page, "অভিভাবক টাকা দিতে এলে: মেনুর “ফি আদায়” পাতা খুলুন");
      const box = await need(page.locator('#fee-search input[name="q"]'), "খোঁজার ঘর পাওয়া যায়নি।");
      await say(page, "শিক্ষার্থীর Student ID, নাম, রোল বা অভিভাবকের মোবাইল লিখে খুঁজুন", 1200);
      await typeInto(page, box, code);
      await press(page, page.locator('#fee-search button[type="submit"]'));
      const dues = await need(page.locator("#dues"), "বকেয়ার তালিকা আসেনি।");
      await ring(page, dues);
      await say(page, "নিচে শিক্ষার্থীর বকেয়া মাসগুলো: কোন মাসের ফি কত, জরিমানা কত");
      const ticks = page.locator('#dues input[name="invoice"]');
      const n = Math.min(2, await ticks.count());
      if (!n) throw new Stop("টিক দেওয়ার মতো কোনো বকেয়া নেই।");
      await say(page, "যে মাসগুলোর টাকা নিচ্ছেন, বাম পাশে টিক দিন", 1200);
      for (let i = 0; i < n; i++) if (!(await ticks.nth(i).isChecked())) await press(page, ticks.nth(i));
      await ring(page, page.locator("#c-amount"));
      await say(page, "টিক দেওয়া মাসগুলোর মোট টাকা নিজে থেকে বসে যায়");
      await ring(page, page.locator("#c-method"));
      await say(page, "পদ্ধতি: নগদ, বিকাশ, নগদ… বিকাশ হলে নিচে TrxID লিখতে হয়");
      const submit = await need(page.locator("#collect-submit"), "টাকা নেওয়ার বোতাম পাওয়া যায়নি।");
      await ring(page, submit);
      await say(page, "সব মিলিয়ে নিয়ে “টাকা নিন” চাপুন", 1200);
      await press(page, submit);
      await need(page.locator("#collected"), "রসিদ তৈরি হয়নি।", 30_000);
      await ring(page, page.locator("#collected"));
      await say(page, "রসিদ তৈরি হয়েছে। প্রিন্ট বোতাম চেপে এক কপি অভিভাবককে দিন", 3500);
      await ring(page, null);
    },
  },
  {
    name: "attendance",
    title: "হাজিরা নেওয়া",
    role: "TEACHER",
    run: async (page) => {
      await page.goto(`${SITE}/admin/attendance`, { waitUntil: "domcontentloaded" });
      if (await page.locator("#off-day").count()) throw new Stop("আজ স্কুল বন্ধের দিন, হাজিরা নেওয়া যায় না। স্কুল খোলার দিনে আবার চালান।");
      await say(page, "মেনুর “হাজিরা” পাতায় আপনার সেকশনগুলো");
      const section = await need(page.locator("#my-sections a").first(), "শিক্ষকের কোনো সেকশন নেই।");
      await ring(page, section);
      await say(page, "সেকশনে চাপুন", 1000);
      await press(page, section);
      const sheet = await need(page.locator("#sheet"), "হাজিরার খাতা খোলেনি।");
      await say(page, "শুরুতে সবাই “উপস্থিত”। শুধু যারা আসেনি তাদের “অ” চাপুন");
      const rows = sheet.locator("li[data-roll]:not([data-on-leave])");
      const count = await rows.count();
      if (count < 3) throw new Stop("সেকশনে যথেষ্ট শিক্ষার্থী নেই।");
      for (const i of [1, Math.min(4, count - 1)]) {
        const absent = rows.nth(i).locator('label:has(input[value="ABSENT"])');
        await ring(page, rows.nth(i));
        await press(page, absent);
      }
      const late = rows.nth(Math.min(2, count - 1)).locator('label:has(input[value="LATE"])');
      await say(page, "দেরিতে এলে “দে”", 1000);
      await press(page, late);
      await ring(page, page.locator("#live-count"));
      await say(page, "নিচে চাপতে চাপতেই গোনা দেখায়: উপস্থিত কতজন, অনুপস্থিত কতজন");
      const save = sheet.locator('button[type="submit"]');
      await say(page, "শেষে “সেভ করুন”", 1000);
      await press(page, save);
      await need(sheet.locator('[role="status"]'), "হাজিরা সেভ হয়নি।", 20_000);
      await say(page, "সেভ হয়েছে। স্কুলে চালু থাকলে অনুপস্থিতদের অভিভাবকের কাছে ১০ মিনিট পর SMS যায়", 3500);
      await ring(page, null);
    },
  },
  {
    name: "marks",
    title: "নম্বর দেওয়া",
    role: "TEACHER",
    // before recording: an exam with a sheet this teacher can still fill
    prepare: async (page) => {
      await page.goto(`${SITE}/admin/marks`, { waitUntil: "domcontentloaded" });
      const exams = page.locator("#exam-list a");
      await need(exams, "শিক্ষকের নম্বর দেওয়ার মতো কোনো পরীক্ষা নেই। ডেমোতে পরীক্ষা আছে কিনা দেখুন।");
      for (const href of await exams.evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""))) {
        await page.goto(`${SITE}${href}`, { waitUntil: "domcontentloaded" });
        for (const sheet of await page.locator("#sheet-list a").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""))) {
          await page.goto(`${SITE}${sheet}`, { waitUntil: "domcontentloaded" });
          if (await page.locator('#mark-sheet input[data-col]:not([disabled])').count()) return { exam: href, sheet };
        }
      }
      throw new Stop("নম্বর দেওয়া যায় এমন কোনো শিট পাওয়া যায়নি (সময় শেষ বা লক)।");
    },
    run: async (page, { exam, sheet }) => {
      await page.goto(`${SITE}/admin/marks`, { waitUntil: "domcontentloaded" });
      await say(page, "মেনুর “মার্কস এন্ট্রি”: যে পরীক্ষাগুলোতে আপনার নম্বর দেওয়ার আছে");
      const link = await need(page.locator(`#exam-list a[href="${exam}"]`), "পরীক্ষা পাওয়া যায়নি।");
      await ring(page, link);
      await press(page, link);
      const sheetLink = await need(page.locator(`#sheet-list a[href="${sheet}"]`), "শিট পাওয়া যায়নি।");
      await ring(page, page.locator("#sheet-list"));
      await say(page, "বাঁ দিক থেকে শাখা আর বিষয় বাছুন", 1200);
      await press(page, sheetLink);
      await page.waitForURL((u) => u.search.includes("subject="), { timeout: 20_000 }).catch(() => {});
      const form = await need(page.locator("#mark-sheet"), `নম্বরের শিট খোলেনি (${page.url()})।`, 30_000);
      await say(page, "প্রতিটা শিক্ষার্থীর পাশে নম্বর লিখুন। Enter চাপলে নিচের ঘরে যায়");
      const cells = form.locator("input[data-col]:not([disabled])");
      const col = await cells.first().getAttribute("data-col");
      const column = form.locator(`input[data-col="${col}"]:not([disabled])`);
      const n = Math.min(6, await column.count());
      await ring(page, column.first());
      await press(page, column.first());
      for (let i = 0; i < n; i++) {
        await column.nth(i).fill("");
        await page.keyboard.type(String(14 + Math.floor(Math.random() * 11)), { delay: 110 });
        await page.keyboard.press("Enter");
        await wait(250);
      }
      await say(page, "পরীক্ষা না দিলে ডান পাশে “অনুপস্থিত” টিক দিন");
      const save = await need(page.locator("#marks-submit"), "সেভের বোতাম পাওয়া যায়নি।");
      await ring(page, save);
      await say(page, "শেষে “নম্বর সেভ করুন”", 1000);
      await press(page, save);
      await need(page.locator("#marks-saved"), "নম্বর সেভ হয়নি।", 20_000);
      await say(page, "সেভ হয়েছে। নম্বর দেওয়ার শেষ সময়ের আগে যতবার খুশি বদলানো যায়", 3500);
      await ring(page, null);
    },
  },
  {
    name: "student-admit",
    title: "নতুন শিক্ষার্থী ভর্তি",
    role: "ADMIN",
    run: async (page) => {
      const kid = pick([
        { bn: "নুসরাত জাহান", en: "NUSRAT JAHAN", father: "মোঃ আব্দুর রহিম", mother: "রোকসানা বেগম", gender: "FEMALE" },
        { bn: "মোঃ রাকিব হাসান", en: "MD RAKIB HASAN", father: "মোঃ জসিম উদ্দিন", mother: "শাহনাজ পারভীন", gender: "MALE" },
        { bn: "তাসনিম আক্তার", en: "TASNIM AKTER", father: "মোঃ কামরুল ইসলাম", mother: "নাজমা খাতুন", gender: "FEMALE" },
      ]);
      await page.goto(`${SITE}/admin/students/new`, { waitUntil: "domcontentloaded" });
      await say(page, "মেনুর “শিক্ষার্থী” → “নতুন ভর্তি”: ফর্মটা পাঁচ ধাপে");
      await ring(page, await need(page.locator("#admission-steps"), "ভর্তির ফর্ম খোলেনি।"));
      await say(page, "ক্লাস ও সেকশন → শিক্ষার্থী → পিতা-মাতা ও অভিভাবক → ঠিকানা → প্রিভিউ", 2500);

      // 1. class and section: the first class (no groups or electives to choose there)
      const cls = page.locator("#classId");
      await ring(page, cls);
      await say(page, "ক্লাস, সেকশন আর রোল বাছুন। রোল নিজে থেকে পরের নম্বর বসায়", 2200);
      const next = page.locator("#step-next");
      await press(page, next);

      // 2. the student
      const nameBn = await need(page.locator('[id="student.nameBn"]'), "শিক্ষার্থীর ধাপ খোলেনি।");
      await say(page, "শিক্ষার্থীর নাম বাংলায় ও ইংরেজিতে, জন্মতারিখ, জন্ম নিবন্ধন নম্বর", 1400);
      await typeInto(page, nameBn, kid.bn);
      await typeInto(page, page.locator('[id="student.nameEn"]'), kid.en);
      const year = new Date().getFullYear() - 7;
      await page.locator('[id="student.dateOfBirth"]').fill(`${year}-03-15`);
      await typeInto(page, page.locator('[id="student.birthRegNo"]'), `${year}${digits(13)}`);
      await page.locator('[id="student.gender"]').selectOption(kid.gender);
      await page.locator('[id="student.religion"]').selectOption("ISLAM");
      await ring(page, page.locator("#admit-photo-pick"));
      await say(page, "ছবি দিতে “ছবি বাছাই”, মোবাইলে “ক্যামেরায় তুলুন”");
      await press(page, next);

      // 3. parents and guardian
      const father = await need(page.locator('[id="student.fatherName"]'), "পিতা-মাতার ধাপ খোলেনি।");
      await say(page, "পিতা ও মাতার নাম (মার্কশিটে ছাপা হবে) আর মোবাইল", 1400);
      await typeInto(page, father, kid.father);
      await typeInto(page, page.locator('[id="student.fatherPhone"]'), `017${digits(8)}`);
      await typeInto(page, page.locator('[id="student.motherName"]'), kid.mother);
      await ring(page, page.locator("#guardian-choice"));
      await say(page, "অভিভাবক কে বাছুন: তাঁর মোবাইলেই SMS যায়, তিনিই পোর্টালে লগইন করেন", 2600);
      await press(page, next);

      // 4. the address: written by hand here (the list works the same way)
      await need(page.locator('[data-address="present"]'), "ঠিকানার ধাপ খোলেনি।");
      await say(page, "ঠিকানা তালিকা থেকে বাছুন; না পেলে হাতে লিখুন", 1400);
      const byHand = page.locator('[data-address="present"] summary');
      await press(page, byHand);
      await typeInto(page, page.locator('[id="student.presentAddress"]'), "গ্রাম: চরপাড়া, ডাকঘর: সদর, জামালপুর");
      const same = page.locator('[id="student.sameAddress"]');
      if (!(await same.isChecked())) await press(page, same);
      await press(page, next);

      // 5. the preview, then admit
      await need(page.locator("#admission-preview"), "প্রিভিউ খোলেনি।");
      await say(page, "সব তথ্য মিলিয়ে নিন। ভুল থাকলে সেই অংশের “সংশোধন” চাপুন", 2600);
      const admit = await need(page.locator("#admit"), "ভর্তির বোতাম পাওয়া যায়নি।");
      await ring(page, admit);
      await say(page, "সব ঠিক থাকলে “ভর্তি নিশ্চিত করুন”", 1200);
      await press(page, admit);
      // a warning (e.g. the age for the class) asks once more: seen, admit anyway
      const accept = page.locator('input[name="acceptWarnings"]');
      const done = page.locator("#admitted");
      await Promise.race([done.waitFor({ timeout: 30_000 }), accept.waitFor({ timeout: 30_000 })]).catch(() => {});
      if (!(await done.count()) && (await accept.count())) {
        await say(page, "হলুদ সতর্কতা দেখে নিশ্চিত হলে টিক দিয়ে আবার চাপুন", 1800);
        await press(page, accept);
        await press(page, page.locator("#admit"));
      }
      await need(done, "ভর্তি হয়নি (ফর্মে লাল ঘর আছে কিনা দেখুন)।", 30_000);
      await ring(page, done);
      await say(page, "ভর্তি হয়েছে। Student ID নিজে থেকে তৈরি হয়; চাইলে ভর্তি ফরম প্রিন্ট করুন", 3500);
      await ring(page, null);
    },
  },
];

// ── one video: log in, find what it needs, record, keep the file ──

async function make(browser: Browser, v: Video) {
  const login = await loginState(browser, v.role);
  let data: Record<string, string>;
  let state: Awaited<ReturnType<BrowserContext["storageState"]>>;
  try {
    data = (await v.prepare?.(login.page)) ?? {};
    state = await login.context.storageState();
  } finally {
    await login.context.close();
  }
  const context: BrowserContext = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1, locale: "bn-BD", storageState: state, recordVideo: { dir: TMP, size: SIZE } });
  await context.addInitScript(OVERLAY);
  const page = await context.newPage();
  const video = page.video();
  let ok = false;
  try {
    await v.run(page, data);
    ok = true;
  } finally {
    await context.close(); // the video file is written when its page closes
    const file = await video?.path();
    if (file && ok) {
      mkdirSync(OUT, { recursive: true });
      renameSync(file, path.join(OUT, `${v.name}.webm`));
    } else if (file) {
      rmSync(file, { force: true });
    }
  }
}

async function launch() {
  for (const channel of ["chrome", "msedge"] as const) {
    try {
      return await chromium.launch({
        channel,
        headless: !SHOW,
        // one CSS pixel = one video pixel: with Windows' display scaling (125%, 150%) a shown window
        // otherwise draws the page smaller and the video gets a grey band below it
        args: ["--force-device-scale-factor=1", ...(SHOW && AT ? [`--window-position=${AT}`] : [])],
      });
    } catch {
      // the next one
    }
  }
  throw new Stop("Chrome বা Edge পাওয়া যায়নি। কম্পিউটারে Google Chrome ইনস্টল করে আবার চালান।");
}

async function main() {
  const list = VIDEOS.filter((v) => !ONLY || ONLY.includes(v.name));
  if (!list.length) throw new Stop(`--only-এর নাম মেলেনি। নামগুলো: ${VIDEOS.map((v) => v.name).join(", ")}`);
  console.log(`ডেমো স্কুল: ${SITE}`);
  const browser = await launch();
  let failed = 0;
  try {
    for (const v of list) {
      process.stdout.write(`• ${v.title} (${v.name}) … `);
      try {
        await make(browser, v);
        console.log(`✓ public/manual/videos/${v.name}.webm`);
      } catch (e) {
        failed++;
        if (e instanceof Stop && /ডেমো স্কুল নয়/.test(e.message)) throw e;
        console.log(`✗ ${e instanceof Stop ? e.message : (e as Error).message}`);
      }
    }
  } finally {
    await browser.close();
    rmSync(TMP, { recursive: true, force: true });
  }
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Stop ? e.message : e}`);
  process.exitCode = 1;
});
