// Development only (T27.5): holidays for a test school's website — the year's national days, a
// winter break, and a part-day holiday the day after tomorrow (so the home page's bar shows).
// Through the real rules (addHoliday); a day already a holiday is skipped, so running it again adds
// nothing. All shown on the website.
import { addDays, toDhakaYmd } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { addHoliday, HolidayInput } from "@/server/academic/holidays";

export async function fillHolidaysDemo(schoolId: number, adminId: number, now = new Date()) {
  const sdb = forSchool(schoolId);
  const today = toDhakaYmd(now);
  const y = today.slice(0, 4);
  const list = [
    { title: "শহীদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস", from: `${y}-02-21` },
    { title: "স্বাধীনতা ও জাতীয় দিবস", from: `${y}-03-26` },
    { title: "বাংলা নববর্ষ", from: `${y}-04-14` },
    { title: "মে দিবস", from: `${y}-05-01` },
    { title: "বিজয় দিবস", from: `${y}-12-16` },
    { title: "শীতকালীন ছুটি", from: `${y}-12-24`, to: `${y}-12-31` },
    { title: "শিক্ষক-অভিভাবক সভা", from: addDays(today, 2), closesAt: "12:00" },
  ];
  const out = { holidays: 0, skipped: 0 };
  for (const h of list) {
    const r = await addHoliday(sdb, schoolId, HolidayInput.parse({ to: "", ...h }), adminId);
    if (r.ok) out.holidays++;
    else out.skipped++;
  }
  return out;
}
