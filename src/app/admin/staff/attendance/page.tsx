// /admin/staff/attendance?date=2026-11-01          — take or edit one day (US-4.2)
// /admin/staff/attendance?view=month&month=2026-11 — the month grid with totals
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CalendarOff, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { ExportLinks } from "@/components/export-links";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, dateOnly, isYmd, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { addMonthsYm, isYm } from "@/server/services/attendance";
import { saveStaffAttendanceAction } from "@/server/staff/attendance-actions";
import { staffAttendanceDay, staffAttendanceMonth, type OffDay } from "@/server/staff/attendance";
import { StaffDayForm } from "./day-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function StaffAttendancePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <StaffAttendance searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function StaffAttendance({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("staff.manage");
  await requireFeature("attendance");
  await connection(); // "today" depends on the current time
  const t = await getTranslations("staffAttendance");
  const sp = await searchParams;
  const today = toDhakaYmd(new Date());
  const month = one(sp.view) === "month";
  const ym = isYm(one(sp.month)) ? one(sp.month) : today.slice(0, 7);
  const date = isYmd(one(sp.date)) && one(sp.date) <= today ? one(sp.date) : today;

  return (
    <div className="max-w-6xl space-y-4">
      <Link href="/admin/staff" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <nav aria-label={t("views")} className="flex w-fit gap-1 rounded-lg border p-0.5">
        {(["day", "month"] as const).map((v) => {
          const on = (v === "month") === month;
          const href = v === "day" ? `/admin/staff/attendance?date=${month ? today : date}` : `/admin/staff/attendance?view=month&month=${date.slice(0, 7)}`;
          return (
            <Link key={v} href={href} aria-current={on ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t(`view.${v}`)}
            </Link>
          );
        })}
      </nav>
      {month ? <MonthView ym={ym} today={today} /> : <DayView date={date} today={today} />}
    </div>
  );
}

async function offText(off: OffDay) {
  const t = await getTranslations("staffAttendance");
  const td = await getTranslations("generalSettings");
  return off.kind === "holiday" ? t("offHoliday", { title: off.title }) : t("offWeekly", { day: td(`days.${off.day}`) });
}

async function DayView({ date, today }: { date: string; today: string }) {
  const t = await getTranslations("staffAttendance");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const day = await staffAttendanceDay(sdb, date);
  const dayHref = (d: string) => `/admin/staff/attendance?date=${d}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={dayHref(addDays(date, -1))} aria-label={t("prevDay")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronLeft className="size-4" />
        </Link>
        <form action="/admin/staff/attendance" className="flex items-center gap-2">
          <Input key={date} id="att-date" type="date" name="date" defaultValue={date} max={today} aria-label={t("date")} className="w-auto" />
          <Button type="submit" size="sm" variant="outline" className="h-8">
            {t("show")}
          </Button>
        </form>
        {date < today && (
          <Link href={dayHref(addDays(date, 1))} aria-label={t("nextDay")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
            <ChevronRight className="size-4" />
          </Link>
        )}
        <span id="day-title" className="font-medium">
          {format.dateTime(dateOnly(date), { dateStyle: "full", timeZone: "UTC" })}
        </span>
        {date === today && <Badge variant="secondary">{t("today")}</Badge>}
        {!day.off && (day.taken ? <Badge variant="outline">{t("taken")}</Badge> : <Badge variant="destructive">{t("notTaken")}</Badge>)}
      </div>

      {day.off ? (
        <p id="off-day" className="flex items-center gap-2 rounded-md border p-6 text-sm text-muted-foreground">
          <CalendarOff className="size-5" />
          {await offText(day.off)}
        </p>
      ) : day.staff.length === 0 ? (
        <p id="no-staff" className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          {t("noStaff")}{" "}
          <Link href="/admin/staff/new" className="underline">
            {t("addStaff")}
          </Link>
        </p>
      ) : (
        <>
          {day.taken && (
            <p id="day-tally" className="text-sm text-muted-foreground">
              {t("tally", { present: day.tally.present, late: day.tally.late, absent: day.tally.absent, leave: day.tally.leave })}
            </p>
          )}
          <StaffDayForm
            key={date}
            action={saveStaffAttendanceAction.bind(null, date)}
            rows={day.staff.map((s) => ({ id: s.id, name: bn ? (s.nameBn ?? s.nameEn) : s.nameEn, designation: s.designation, isActive: s.isActive, status: s.status, onLeave: s.onLeave }))}
          />
        </>
      )}
    </div>
  );
}

const CELL: Record<string, string> = {
  PRESENT: "text-emerald-700 dark:text-emerald-400",
  LATE: "text-amber-600 dark:text-amber-400",
  ABSENT: "bg-red-50 text-red-700 font-semibold dark:bg-red-950 dark:text-red-300",
  LEAVE: "text-sky-700 dark:text-sky-400",
};

async function MonthView({ ym, today }: { ym: string; today: string }) {
  const t = await getTranslations("staffAttendance");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const m = await staffAttendanceMonth(sdb, ym, today);
  const monthHref = (x: string) => `/admin/staff/attendance?view=month&month=${x}`;
  const next = addMonthsYm(ym, 1);
  const num = (n: number) => format.number(n);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={monthHref(addMonthsYm(ym, -1))} aria-label={t("prevMonth")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronLeft className="size-4" />
        </Link>
        <span id="month-title" className="min-w-32 text-center font-medium">
          {format.dateTime(dateOnly(`${ym}-01`), { month: "long", year: "numeric", timeZone: "UTC" })}
        </span>
        {next <= today.slice(0, 7) && (
          <Link href={monthHref(next)} aria-label={t("nextMonth")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
            <ChevronRight className="size-4" />
          </Link>
        )}
        <span className="ml-auto">
          <ExportLinks report="staff-attendance" query={`month=${ym}`} idPrefix="staff-month" />
        </span>
      </div>

      {m.missed.length > 0 && (
        <p id="missed" className="rounded-md border border-amber-500/40 bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {t("missed", { n: m.missed.length })}{" "}
          {m.missed.slice(0, 8).map((d, i) => (
            <span key={d}>
              {i > 0 && ", "}
              <Link href={`/admin/staff/attendance?date=${d}`} className="underline">
                {format.dateTime(dateOnly(d), { day: "numeric", month: "short", timeZone: "UTC" })}
              </Link>
            </span>
          ))}
          {m.missed.length > 8 && " …"}
        </p>
      )}

      {m.staff.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noStaff")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table id="month-grid" className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="sticky left-0 z-10 bg-muted p-2 text-left font-medium">{t("name")}</th>
                <th className="p-1 px-2 text-right font-medium">%</th>
                {(["present", "late", "absent", "leave"] as const).map((k) => (
                  <th key={k} className={cn("p-1 text-center font-medium", k === "leave" && "border-r")} title={t(`status.${k.toUpperCase()}`)}>
                    {t(`short.${k.toUpperCase()}`)}
                  </th>
                ))}
                {m.lateToAbsent > 0 && (
                  <th className="border-r p-1 text-center font-medium" title={t("lateAbsentTitle", { n: m.lateToAbsent })}>
                    {t("lateAbsentShort")}
                  </th>
                )}
                {m.days.map((d) => (
                  <th key={d.date} className={cn("min-w-6 p-1 text-center font-normal tabular-nums", d.off && "bg-muted text-muted-foreground")} title={d.off ? (d.off.kind === "holiday" ? d.off.title : undefined) : undefined}>
                    <Link href={`/admin/staff/attendance?date=${d.date}`} className={cn("hover:underline", d.future && "pointer-events-none opacity-50")}>
                      {num(Number(d.date.slice(8)))}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.staff.map((s) => (
                <tr key={s.id} data-staff={s.id} className="border-b last:border-0">
                  <td className="sticky left-0 z-10 bg-background p-2 whitespace-nowrap">
                    <Link href={`/admin/staff/${s.id}`} className="font-medium hover:underline">
                      {bn ? (s.nameBn ?? s.nameEn) : s.nameEn}
                    </Link>
                  </td>
                  <td className="p-1 px-2 text-right font-medium tabular-nums">{s.tally.rate === null ? "—" : `${num(s.tally.rate)}%`}</td>
                  {(["present", "late", "absent", "leave"] as const).map((k, i) => (
                    <td key={k} className={cn("p-1 text-center tabular-nums", i === 3 && "border-r")}>
                      {num(s.tally[k])}
                    </td>
                  ))}
                  {m.lateToAbsent > 0 && <td className={cn("border-r p-1 text-center tabular-nums", s.lateAbsent > 0 && "font-semibold text-red-700 dark:text-red-300")}>{num(s.lateAbsent)}</td>}
                  {s.statuses.map((st, i) => {
                    const d = m.days[i];
                    return (
                      <td key={d.date} className={cn("p-1 text-center", d.off ? "bg-muted text-muted-foreground" : st && CELL[st])}>
                        {st ? t(`short.${st}`) : d.off ? "·" : ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("legend")}</p>
      {m.lateToAbsent > 0 && <p className="text-xs text-muted-foreground">{t("lateAbsentTitle", { n: m.lateToAbsent })}</p>}
    </div>
  );
}
