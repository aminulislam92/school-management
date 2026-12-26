// T27.3/T27.4: a website holiday's dates and closing time in words, for the home page's bar and
// /holidays — "১৬ ডিসেম্বর, বুধবার", "২২–২৮ ডিসেম্বর", "দুপুর ১২:০০".
import { getFormatter, getLocale } from "next-intl/server";
import { dateOnly } from "@/lib/dates";
import type { HolidayRange } from "@/server/services/school-days";
import { clockLabel } from "@/server/school/site-holidays-rules";

export async function holidayWords() {
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const day = (ymd: string, weekday = true) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "long", ...(weekday ? { weekday: "long" } : {}), timeZone: "UTC" });
  return {
    /** One day with its weekday; a range "22–28 December" (across months/years: both written out). */
    dates: (r: HolidayRange) => (r.days === 1 ? day(r.from) : format.dateTimeRange(dateOnly(r.from), dateOnly(r.to), { day: "numeric", month: "long", timeZone: "UTC" })),
    day,
    time: (r: HolidayRange) => (r.closesAt ? clockLabel(r.closesAt, bn, (n) => format.number(n, { useGrouping: false })) : null),
    days: (n: number) => format.number(n),
    year: (y: number) => format.number(y, { useGrouping: false }),
  };
}
