// /admin/time-attendance/monthly?month=2026-12 — the staff's month from the machines (T23.7):
// days present / late / absent / on leave, half days, "N late = 1 absent", minutes late and early,
// hours worked. Excel and PDF (/api/export/ta-staff-month).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { addMonthsYm, isYm } from "@/server/services/attendance";
import { hoursText } from "@/server/services/ta-month";
import { staffMonth } from "@/server/time-attendance/reports";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function MonthlyPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("timeAttendance.monthly");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Month searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Month({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("timeAttendance.setup");
  await connection();
  const t = await getTranslations("timeAttendance.monthly");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const today = toDhakaYmd(new Date());
  const sp = await searchParams;
  const ym = isYm(one(sp.month)) && one(sp.month) <= today.slice(0, 7) ? one(sp.month) : today.slice(0, 7);
  const { sdb } = await getSchoolDb();
  const m = await staffMonth(sdb, ym, today);
  const href = (x: string) => `/admin/time-attendance/monthly?month=${x}`;
  const next = addMonthsYm(ym, 1);
  const n = (x: number) => format.number(x);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href(addMonthsYm(ym, -1))} aria-label={t("prev")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}><ChevronLeft className="size-4" /></Link>
        <span className="min-w-32 text-center font-medium">{format.dateTime(dateOnly(`${ym}-01`), { month: "long", year: "numeric", timeZone: "UTC" })}</span>
        {next <= today.slice(0, 7) && <Link href={href(next)} aria-label={t("next")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}><ChevronRight className="size-4" /></Link>}
        <span className="ml-auto"><ExportLinks report="ta-staff-month" query={`month=${ym}`} idPrefix="ta-month" /></span>
      </div>
      {m.lateToAbsent > 0 && <p className="text-xs text-muted-foreground">{t("lateCutNote", { n: m.lateToAbsent })}</p>}
      {m.staff.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="ta-month">
            <TableHeader>
              <TableRow>
                <TableHead>{t("cols.name")}</TableHead>
                {(["present", "late", "absent", "leave", "halfDays"] as const).map((k) => <TableHead key={k} className="text-right">{t(`cols.${k}`)}</TableHead>)}
                {m.lateToAbsent > 0 && <TableHead className="text-right">{t("cols.lateCut")}</TableHead>}
                <TableHead className="text-right">{t("cols.lateMinutes")}</TableHead>
                <TableHead className="text-right">{t("cols.earlyMinutes")}</TableHead>
                <TableHead className="text-right">{t("cols.worked")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.staff.map((s) => (
                <TableRow key={s.id} data-staff={s.id}>
                  <TableCell>
                    <span className="font-medium">{(bn ? s.nameBn : null) || s.nameEn}</span>
                    <span className="block text-xs text-muted-foreground">{s.designation}{s.pin !== null && ` · PIN ${s.pin}`}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{n(s.tally.present)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(s.tally.late)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(s.tally.absent)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(s.tally.leave)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(s.halfDays)}</TableCell>
                  {m.lateToAbsent > 0 && <TableCell className="text-right font-semibold tabular-nums">{n(s.lateAbsent)}</TableCell>}
                  <TableCell className="text-right tabular-nums">{n(s.lateMinutes)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(s.earlyMinutes)}</TableCell>
                  <TableCell className="text-right tabular-nums">{hoursText(s.workedMinutes)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
