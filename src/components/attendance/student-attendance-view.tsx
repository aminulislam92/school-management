// One student's attendance: month calendar (week starts Saturday, as in Bangladeshi schools),
// totals and absent days. A server component; used on the student profile and later in the portal.
// `href(month)` builds the link for another month, so each page keeps its own address.
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { dateOnly } from "@/lib/dates";
import type { StudentAttendance } from "@/server/attendance/student";
import { weekdayOf } from "@/server/services/school-days";

const WEEK = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"] as const;

const DAY_STYLE: Record<string, string> = {
  PRESENT: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
  LATE: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
  ABSENT: "bg-red-600 text-white",
  LEAVE: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-100",
};

export async function StudentAttendanceView({ data, bn, href }: { data: StudentAttendance; bn: boolean; href: (month: string) => string }) {
  const t = await getTranslations("studentAttendance");
  const ts = await getTranslations("staffAttendance");
  const td = await getTranslations("generalSettings");
  const format = await getFormatter();
  const num = (n: number) => format.number(n);
  const monthName = (ym: string, short = false) => format.dateTime(dateOnly(`${ym}-01`), { month: short ? "short" : "long", year: "numeric", timeZone: "UTC" });
  const blanks = WEEK.indexOf(weekdayOf(data.calendar[0].date) as (typeof WEEK)[number]);
  const rate = (r: number | null) => (r === null ? "—" : `${num(r)}%`);
  const counts = (x: StudentAttendance["monthTally"]) => t("counts", { present: x.present, late: x.late, absent: x.absent, leave: x.leave });
  const low = (r: number | null) => r !== null && r < 75;

  return (
    <div className="space-y-4" id="student-attendance">
      <p className="text-sm text-muted-foreground">
        {t("where", { session: data.session, class: bn ? data.class.nameBn : data.class.nameEn, section: data.section })}
        {data.sessions.length > 1 && (
          <span className="ml-2 inline-flex flex-wrap gap-1">
            {data.sessions.map((s) => (
              <Link key={s.name} href={href(s.firstMonth)} className={cn("underline-offset-4 hover:underline", s.name === data.session && "font-medium text-foreground")}>
                {s.name}
              </Link>
            ))}
          </span>
        )}
      </p>

      <div className="grid gap-3 sm:grid-cols-3" id="att-totals">
        <Stat label={t("sessionRate")} value={rate(data.sessionTally.rate)} note={counts(data.sessionTally)} warn={low(data.sessionTally.rate)} />
        <Stat label={t("monthRate", { month: monthName(data.month) })} value={rate(data.monthTally.rate)} note={counts(data.monthTally)} warn={low(data.monthTally.rate)} />
        <Stat label={t("absentDays")} value={num(data.sessionTally.absent)} note={t("inSession")} />
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,26rem)_16rem]">
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center justify-between gap-2">
            {data.prev ? (
              <Link href={href(data.prev)} aria-label={t("prevMonth")} className={buttonVariants({ variant: "ghost", size: "icon-sm" })}>
                <ChevronLeft className="size-4" />
              </Link>
            ) : (
              <span className="size-7" />
            )}
            <span id="cal-month" className="font-medium">{monthName(data.month)}</span>
            {data.next ? (
              <Link href={href(data.next)} aria-label={t("nextMonth")} className={buttonVariants({ variant: "ghost", size: "icon-sm" })}>
                <ChevronRight className="size-4" />
              </Link>
            ) : (
              <span className="size-7" />
            )}
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs" id="calendar">
            {WEEK.map((d) => (
              <div key={d} className="py-1 font-medium text-muted-foreground">{td(`days.${d}`)}</div>
            ))}
            {Array.from({ length: blanks }, (_, i) => (
              <div key={`b${i}`} />
            ))}
            {data.calendar.map((d) => {
              const title = d.status ? `${ts(`status.${d.status}`)}${d.inAt ? ` · ${t("machineIn", { time: format.dateTime(d.inAt, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }) })}` : ""}` : d.off ? (d.off.kind === "holiday" ? d.off.title : t("weeklyOff")) : undefined;
              return (
                <div
                  key={d.date}
                  data-date={d.date}
                  data-status={d.status ?? (d.off ? "OFF" : "")}
                  title={title}
                  className={cn(
                    "flex aspect-square flex-col items-center justify-center rounded-md text-sm tabular-nums",
                    d.status ? DAY_STYLE[d.status] : d.off ? "bg-muted text-muted-foreground" : d.missed ? "border border-dashed border-amber-500" : "text-muted-foreground/60",
                  )}
                >
                  {num(Number(d.date.slice(8)))}
                  {d.status && d.status !== "PRESENT" && <span className="text-[10px] leading-none">{ts(`short.${d.status}`)}</span>}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{t("legend")}</p>
        </div>

        <div className="space-y-3">
          {data.months.length > 0 && (
            <div className="rounded-md border p-3">
              <p className="mb-2 text-sm font-medium">{t("byMonth")}</p>
              <ul className="space-y-1 text-sm" id="att-months">
                {data.months.map((m) => (
                  <li key={m.ym} className="flex items-center justify-between gap-2">
                    <Link href={href(m.ym)} className={cn("hover:underline", m.ym === data.month && "font-medium")}>
                      {monthName(m.ym, true)}
                    </Link>
                    <span className={cn("tabular-nums", low(m.rate) && "text-red-700 dark:text-red-400")}>
                      {rate(m.rate)}
                      {m.absent > 0 && <span className="ml-1 text-xs text-muted-foreground">({t("absentShort", { n: m.absent })})</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-md border p-3">
            <p className="mb-2 text-sm font-medium">{t("absentList")}</p>
            {data.absentDays.length === 0 ? (
              <p className="text-sm text-muted-foreground" id="no-absent">{t("noAbsent")}</p>
            ) : (
              <ul className="space-y-0.5 text-sm" id="absent-days">
                {data.absentDays.slice(0, 15).map((d) => (
                  <li key={d}>
                    <Link href={href(d.slice(0, 7))} className="hover:underline">
                      {format.dateTime(dateOnly(d), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                    </Link>
                  </li>
                ))}
                {data.absentDays.length > 15 && <li className="text-muted-foreground">{t("more", { n: data.absentDays.length - 15 })}</li>}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, note, warn }: { label: string; value: string; note: string; warn?: boolean }) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-2xl font-semibold tabular-nums", warn && "text-red-700 dark:text-red-400")}>{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
