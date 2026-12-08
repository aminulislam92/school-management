// Development only (T20.3): made-up pop-up messages for a test school, so the website shows one
// and the admin page has all its states. Through the real rules (addPopup, setPopupImage):
// "admission open" (home page, a drawn picture, a button to /admission, ends in 20 days) shows;
// a health warning for every page (closes after 10 s) waits behind it (one a visit); a sports day
// starts in 10 days (not yet). Running it again adds nothing (by title).
import sharp from "sharp";
import { forSchool } from "@/server/db/school-db";
import type { PopupInput } from "@/server/school/popup-rules";
import { addPopup, setPopupImage } from "@/server/school/popups";

const DAY = 86_400_000;

/** A 1200×800 picture with no words: a coloured sky, a sun, a school-house shape. */
export function popupPicture() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe3ff"/><stop offset="1" stop-color="#eaf6ff"/></linearGradient></defs>
    <rect width="1200" height="800" fill="url(#s)"/>
    <circle cx="980" cy="170" r="90" fill="#ffd34d"/>
    <rect y="620" width="1200" height="180" fill="#5cb85c"/>
    <rect x="380" y="360" width="440" height="270" fill="#f4e3c1" stroke="#7a5230" stroke-width="8"/>
    <polygon points="350,370 600,200 850,370" fill="#c0392b"/>
    <rect x="560" y="480" width="80" height="150" fill="#7a5230"/>
    <rect x="430" y="420" width="80" height="70" fill="#9fd3ff" stroke="#7a5230" stroke-width="6"/>
    <rect x="690" y="420" width="80" height="70" fill="#9fd3ff" stroke="#7a5230" stroke-width="6"/>
    <rect x="596" y="120" width="8" height="90" fill="#555"/><rect x="604" y="120" width="70" height="44" fill="#006a4e"/><circle cx="632" cy="142" r="13" fill="#f42a41"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function fillPopupsDemo(schoolId: number, now = new Date()) {
  const sdb = forSchool(schoolId);
  const admin = await sdb.user.findFirst({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin login.");
  const base = { body: null, linkLabel: null, linkUrl: null, startsAt: null, endsAt: null, autoCloseSec: 8, everyPage: false, isActive: true } satisfies Omit<PopupInput, "title">;
  const list: (PopupInput & { picture?: boolean })[] = [
    { ...base, title: "২০২৭ শিক্ষাবর্ষে ভর্তি চলছে", body: "প্লে থেকে নবম শ্রেণি পর্যন্ত ভর্তি চলছে। অনলাইনে আবেদন করুন, আবেদনের শেষ তারিখ বিজ্ঞপ্তিতে দেখুন।", linkLabel: "আবেদন করুন", linkUrl: "/admission", endsAt: new Date(now.getTime() + 20 * DAY), picture: true },
    { ...base, title: "ডেঙ্গু থেকে সাবধান", body: "বাড়ির আশেপাশে পানি জমতে দেবেন না। জ্বর হলে দেরি না করে ডাক্তার দেখান।", autoCloseSec: 10, everyPage: true },
    { ...base, title: "বার্ষিক ক্রীড়া প্রতিযোগিতা", body: "সকল শিক্ষার্থী ও অভিভাবককে আমন্ত্রণ।", linkLabel: "নোটিশ দেখুন", linkUrl: "/notices", startsAt: new Date(now.getTime() + 10 * DAY), endsAt: new Date(now.getTime() + 15 * DAY) },
  ];
  const out = { popups: 0, pictures: 0 };
  for (const { picture, ...p } of list) {
    if (await sdb.sitePopup.findFirst({ where: { title: p.title }, select: { id: true } })) continue;
    const r = await addPopup(sdb, schoolId, p, admin.id);
    if (!r.ok) break; // the school already has 10
    out.popups++;
    if (picture && (await setPopupImage(sdb, schoolId, r.id, await popupPicture(), admin.id)).ok) out.pictures++;
  }
  return out;
}
