// T27.3/T27.4: the holidays on a school's website — only those the school left "on the website"
// (Holiday.onWebsite). The home page's bar and the /holidays page.
import "server-only";
import { addDays, dateOnly, toDhakaYmd, ymdOf } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { holidayRanges } from "@/server/services/school-days";
import { MAX_HOLIDAY_DAYS } from "@/server/academic/holiday-schema";
import { BANNER_DAYS_AHEAD, holidayBanner, splitHolidays } from "./site-holidays-rules";

async function shownRanges(schoolId: number, from: string, to: string) {
  const rows = await forSchool(schoolId).holiday.findMany({
    where: { onWebsite: true, date: { gte: dateOnly(from), lte: dateOnly(to) } },
    orderBy: { date: "asc" },
    select: { date: true, title: true, closesAt: true, onWebsite: true },
  });
  return holidayRanges(rows.map((r) => ({ date: ymdOf(r.date), title: r.title, closesAt: r.closesAt, onWebsite: r.onWebsite })));
}

/** The home page's bar: today's holiday, or one in the next few days (Dhaka's date). */
export async function homeHolidayBanner(schoolId: number, now: Date) {
  const today = toDhakaYmd(now);
  // a long holiday may have started weeks ago: look back as far as one can last
  return holidayBanner(await shownRanges(schoolId, addDays(today, -MAX_HOLIDAY_DAYS), addDays(today, BANNER_DAYS_AHEAD)), today);
}

/** /holidays: one year's website holidays, still to come first. */
export async function siteHolidays(schoolId: number, year: number, now: Date) {
  // a break across New Year shows whole in both years (29 Dec – 1 Jan, 4 days), not cut at the year's end
  const [first, last] = [`${year}-01-01`, `${year}-12-31`];
  const ranges = await shownRanges(schoolId, addDays(first, -MAX_HOLIDAY_DAYS), addDays(last, MAX_HOLIDAY_DAYS));
  return splitHolidays(ranges.filter((r) => r.to >= first && r.from <= last), toDhakaYmd(now));
}
