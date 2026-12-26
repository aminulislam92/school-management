// T27.3/T27.4: which holidays the school's website shows, and how. No database: tested on its own.
import { addDays } from "@/lib/dates";
import type { HolidayRange } from "@/server/services/school-days";

/** How many days ahead the home page's bar looks. */
export const BANNER_DAYS_AHEAD = 3;

export type HolidayBanner = { range: HolidayRange; when: "today" | "tomorrow" | "soon" };

/**
 * The home page's bar: a holiday (shown on the website) that is on today, or starts within the next
 * BANNER_DAYS_AHEAD days. Today's wins; otherwise the nearest. "tomorrow" only when it starts tomorrow.
 */
export function holidayBanner(ranges: HolidayRange[], today: string): HolidayBanner | null {
  const shown = ranges.filter((r) => r.onWebsite && r.to >= today && r.from <= addDays(today, BANNER_DAYS_AHEAD));
  const now = shown.find((r) => r.from <= today);
  if (now) return { range: now, when: "today" };
  const next = [...shown].sort((a, b) => a.from.localeCompare(b.from))[0];
  if (!next) return null;
  return { range: next, when: next.from === addDays(today, 1) ? "tomorrow" : "soon" };
}

/** /holidays: the website's holidays of a year, the ones still to come (or on now) first, then the past ones. */
export function splitHolidays(ranges: HolidayRange[], today: string) {
  const shown = ranges.filter((r) => r.onWebsite);
  return { coming: shown.filter((r) => r.to >= today), past: shown.filter((r) => r.to < today) };
}

/**
 * A part-day holiday's closing time as people say it: "দুপুর ১২:০০", "সকাল ১১:৩০", "বিকাল ৩:০০" (the
 * digits in the page's language come from `num`); English "12:00 pm".
 */
export function clockLabel(hhmm: string, bn: boolean, num: (n: number) => string = String): string {
  const [h, m] = hhmm.split(":").map(Number);
  const h12 = h % 12 || 12;
  const mm = `${num(Math.floor(m / 10))}${num(m % 10)}`;
  if (!bn) return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
  const part = h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : "সন্ধ্যা";
  return `${part} ${num(h12)}:${mm}`;
}
