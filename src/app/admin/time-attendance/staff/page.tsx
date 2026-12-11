// /admin/time-attendance/staff?date=2026-12-01 — the staff's day from the machines (T23.5): in,
// out, late, early, hours, half day, punches by a way not allowed; correct a day with a reason
// (logged) or take the correction back; count the day again now (the scheduler does it every 5 minutes).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CalendarOff, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, dateOnly, isYmd, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { staffDayBoard } from "@/server/time-attendance/staff-days";
import { backToMachineAction, correctStaffDayAction, recomputeDayAction } from "@/server/time-attendance/staff-days-actions";
import { CorrectForm } from "./correct-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function StaffDaysPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("timeAttendance.staffDays");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Board searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const BADGE: Record<string, string> = {
  PRESENT: "border-emerald-600/40 text-emerald-700 dark:text-emerald-400",
  LATE: "border-amber-500/50 text-amber-700 dark:text-amber-400",
  ABSENT: "border-red-500/50 text-red-700 dark:text-red-300",
  LEAVE: "border-sky-500/50 text-sky-700 dark:text-sky-400",
};

async function Board({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("timeAttendance.setup");
  await connection(); // "today" depends on the current time
  const t = await getTranslations("timeAttendance.staffDays");
  const ts = await getTranslations("staffAttendance.status");
  const tsh = await getTranslations("timeAttendance.shiftNames");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const today = toDhakaYmd(new Date());
  const sp = await searchParams;
  const date = isYmd(one(sp.date)) && one(sp.date) <= today ? one(sp.date) : today;
  const { sdb } = await getSchoolDb();
  const board = await staffDayBoard(sdb, date);
  const href = (d: string) => `/admin/time-attendance/staff?date=${d}`;
  const time = (d: Date | null) => (d ? format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }) : "—");
  const hhmm = (d: Date | null) => (d ? new Date(d.getTime() + 6 * 3_600_000).toISOString().slice(11, 16) : "");
  const mins = (n: number) => (n ? t("minutes", { n }) : "—");
  const hours = (n: number | null) => (n === null ? "—" : t("hours", { h: Math.floor(n / 60), m: n % 60 }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href(addDays(date, -1))} aria-label={t("prevDay")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}><ChevronLeft className="size-4" /></Link>
        <form action="/admin/time-attendance/staff" className="flex items-center gap-2">
          <Input key={date} type="date" name="date" defaultValue={date} max={today} aria-label={t("date")} className="w-auto" />
          <Button type="submit" size="sm" variant="outline" className="h-8">{t("show")}</Button>
        </form>
        {date < today && <Link href={href(addDays(date, 1))} aria-label={t("nextDay")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}><ChevronRight className="size-4" /></Link>}
        <span className="font-medium">{format.dateTime(dateOnly(date), { dateStyle: "full", timeZone: "UTC" })}</span>
        {!board.off && (
          <form action={recomputeDayAction.bind(null, date)} className="ml-auto">
            <Button type="submit" size="sm" variant="outline">{t("recompute")}</Button>
          </form>
        )}
      </div>

      {board.off ? (
        <p className="flex items-center gap-2 rounded-md border p-6 text-sm text-muted-foreground"><CalendarOff className="size-5" />{t("offDay")}</p>
      ) : board.staff.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("name")}</TableHead>
                <TableHead>{t("shift")}</TableHead>
                <TableHead>{t("in")}</TableHead>
                <TableHead>{t("out")}</TableHead>
                <TableHead>{t("late")}</TableHead>
                <TableHead>{t("early")}</TableHead>
                <TableHead>{t("worked")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {board.staff.map((s) => {
                const d = s.day;
                const status = d?.status ?? (s.onLeave ? "LEAVE" : null);
                return (
                  <TableRow key={s.id} data-staff={s.id} className="align-top">
                    <TableCell>
                      <span className="font-medium">{bn ? (s.nameBn ?? s.nameEn) : s.nameEn}</span>
                      <span className="block text-xs text-muted-foreground">{s.designation}{s.pin !== null && ` · PIN ${s.pin}`}</span>
                    </TableCell>
                    <TableCell className="text-sm">{tsh(s.dutyShift)}</TableCell>
                    <TableCell className="tabular-nums">{time(d?.inAt ?? null)}</TableCell>
                    <TableCell className="tabular-nums">{time(d?.outAt ?? null)}</TableCell>
                    <TableCell className="tabular-nums">{mins(d?.lateMinutes ?? 0)}</TableCell>
                    <TableCell className="tabular-nums">{mins(d?.earlyMinutes ?? 0)}</TableCell>
                    <TableCell className="tabular-nums">{hours(d?.workedMinutes ?? null)}</TableCell>
                    <TableCell className="space-y-1">
                      {status ? <Badge variant="outline" className={cn(BADGE[status])}>{ts(status)}</Badge> : <span className="text-sm text-muted-foreground">{s.pin === null ? t("noPin") : t("noPunch")}</span>}
                      {d?.halfDay && <Badge variant="secondary" className="ml-1">{t("halfDay")}</Badge>}
                      {d?.source === "MANUAL" && <span className="block text-xs text-muted-foreground">{t("corrected")}{d.note && `: ${d.note}`}</span>}
                      {!!d?.rejected && <span className="block text-xs text-amber-700 dark:text-amber-400">{t("rejected", { n: d.rejected })}</span>}
                    </TableCell>
                    <TableCell className="min-w-24">
                      <details>
                        <summary className="cursor-pointer text-sm text-primary">{t("correct")}</summary>
                        <div className="mt-2 w-[min(42rem,80vw)] space-y-2 rounded-md border bg-background p-3">
                          <CorrectForm
                            idPrefix={`fix-${s.id}`}
                            action={correctStaffDayAction.bind(null, s.id, date)}
                            saved={{ status: status ?? "PRESENT", inTime: hhmm(d?.inAt ?? null), outTime: hhmm(d?.outAt ?? null) }}
                          />
                          {d?.source === "MANUAL" && (
                            <form action={backToMachineAction.bind(null, s.id, date)}>
                              <Button type="submit" size="sm" variant="ghost">{t("backToMachine")}</Button>
                            </form>
                          )}
                        </div>
                      </details>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
