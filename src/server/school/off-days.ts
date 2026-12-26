// Days without school: the weekly day(s) off from Settings and the holiday list (US-2.6).
// Shared by staff attendance and student attendance — no attendance on these days.
import "server-only";
import { addDays, dateOnly, ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { weekdayOf } from "@/server/services/school-days";

export type OffDay = { kind: "weekly"; day: string } | { kind: "holiday"; title: string };

/** Weekly days off and holidays between two dates (both included), by date. */
export async function offDays(sdb: SchoolDb, from: string, to: string): Promise<Map<string, OffDay>> {
  const [setting, holidays] = await Promise.all([
    sdb.schoolSetting.findFirst({ select: { weeklyHolidays: true } }),
    // a part-day holiday (closesAt: school closes early) is still a school day (T27.2)
    sdb.holiday.findMany({ where: { date: { gte: dateOnly(from), lte: dateOnly(to) }, closesAt: null }, select: { date: true, title: true } }),
  ]);
  const weekly = (setting?.weeklyHolidays as string[] | undefined) ?? [];
  const out = new Map<string, OffDay>();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weekly.includes(weekdayOf(d))) out.set(d, { kind: "weekly", day: weekdayOf(d) });
  }
  for (const h of holidays) out.set(ymdOf(h.date), { kind: "holiday", title: h.title }); // a holiday name wins over "Friday"
  return out;
}
