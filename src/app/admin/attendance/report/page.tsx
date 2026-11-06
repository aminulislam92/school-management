// /admin/attendance/report?section=12&month=2026-11 — a section's month on one sheet (US-5.3).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { ExportLinks } from "@/components/export-links";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { monthReport, reportSections, type ReportSection } from "@/server/attendance/report";
import { addMonthsYm, isYm } from "@/server/services/attendance";

type SearchParams = Promise<{ section?: string | string[]; month?: string | string[] }>;

// Print only the report, on a landscape page, without the app around it.
const PRINT_CSS = `@media print {
  @page { size: A4 landscape; margin: 10mm; }
  body * { visibility: hidden !important; transition: none !important; }
  #report, #report * { visibility: visible !important; }
  #report { position: absolute; left: 0; top: 0; width: 100%; }
  #report table { font-size: 9px; }
  #report .overflow-x-auto { overflow: visible !important; }
}`;

const CELL: Record<string, string> = {
  PRESENT: "text-emerald-700 dark:text-emerald-400",
  LATE: "text-amber-600 dark:text-amber-400",
  ABSENT: "bg-red-50 font-semibold text-red-700 dark:bg-red-950 dark:text-red-300 print:bg-transparent",
  LEAVE: "text-sky-700 dark:text-sky-400",
};

export default function AttendanceReportPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Report({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("attendance.report");
  await connection(); // "this month" and "future days" depend on today
  const t = await getTranslations("attendanceReport");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const today = toDhakaYmd(new Date());
  const sp = await searchParams;
  const { school, sdb } = await getSchoolDb();
  const sections = await reportSections(sdb, user);
  const wanted = Number(sp.section);
  const section = sections.find((s) => s.id === wanted) ?? sections[0];
  const ym = typeof sp.month === "string" && isYm(sp.month) ? sp.month : today.slice(0, 7);
  const label = (s: ReportSection) => `${bn ? s.class.nameBn : s.class.nameEn} — ${s.name}`;
  const href = (sectionId: number, month: string) => `/admin/attendance/report?section=${sectionId}&month=${month}`;

  return (
    <div className="max-w-6xl space-y-4">
      <Link href="/admin/attendance" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {!section ? (
        <p id="no-sections" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSections")}</p>
      ) : (
        <>
          {wanted > 0 && wanted !== section.id && <p id="not-mine" className="text-sm text-muted-foreground">{t("notMine")}</p>}
          <nav aria-label={t("pickSection")} className="flex flex-wrap gap-1">
            {sections.map((s) => (
              <Link key={s.id} href={href(s.id, ym)} aria-current={s.id === section.id ? "page" : undefined} className={cn(buttonVariants({ variant: s.id === section.id ? "secondary" : "ghost", size: "sm" }))}>
                {label(s)}
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={href(section.id, addMonthsYm(ym, -1))} aria-label={t("prevMonth")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
              <ChevronLeft className="size-4" />
            </Link>
            <span id="month-title" className="min-w-32 text-center font-medium">
              {format.dateTime(dateOnly(`${ym}-01`), { month: "long", year: "numeric", timeZone: "UTC" })}
            </span>
            {addMonthsYm(ym, 1) <= today.slice(0, 7) && (
              <Link href={href(section.id, addMonthsYm(ym, 1))} aria-label={t("nextMonth")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
                <ChevronRight className="size-4" />
              </Link>
            )}
            <span className="ml-auto flex gap-2">
              <PrintButton label={t("print")} />
              <ExportLinks report="attendance-month" query={`section=${section.id}&month=${ym}`} idPrefix="month" />
            </span>
          </div>
          <Grid section={section} ym={ym} today={today} school={bn ? school.nameBn : school.nameEn} title={`${label(section)} · ${format.dateTime(dateOnly(`${ym}-01`), { month: "long", year: "numeric", timeZone: "UTC" })}`} />
          <p className="text-xs text-muted-foreground print:hidden">{t("legend")}</p>
        </>
      )}
    </div>
  );
}

async function Grid({ section, ym, today, school, title }: { section: ReportSection; ym: string; today: string; school: string; title: string }) {
  const t = await getTranslations("attendanceReport");
  const ts = await getTranslations("staffAttendance");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const r = await monthReport(sdb, section, ym, today);
  const num = (n: number) => format.number(n);
  const keys = ["present", "late", "absent", "leave"] as const;
  const dim = (d: (typeof r.days)[number]) => d.off || d.outside;

  return (
    <div id="report" className="space-y-3">
      <style>{PRINT_CSS}</style>
      <div className="hidden print:block">
        <p className="text-base font-semibold">{school}</p>
        <p className="text-sm">{t("printTitle", { title })}</p>
      </div>
      <p id="summary" className="text-sm text-muted-foreground">
        {t("summary", { days: r.taughtDays, students: r.rows.filter((x) => !x.left).length })}
        {r.overall.rate !== null && <> · {t("overall", { rate: r.overall.rate })}</>}
      </p>
      {r.missed.length > 0 && (
        <p id="missed" className="rounded-md border border-amber-500/40 bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100 print:hidden">
          {t("missed", { n: r.missed.length })}{" "}
          {r.missed.slice(0, 10).map((d, i) => (
            <span key={d}>
              {i > 0 && ", "}
              <Link href={`/admin/attendance?section=${section.id}&date=${d}`} className="underline">
                {format.dateTime(dateOnly(d), { day: "numeric", month: "short", timeZone: "UTC" })}
              </Link>
            </span>
          ))}
          {r.missed.length > 10 && " …"}
        </p>
      )}
      {r.rows.length === 0 ? (
        <p id="no-students" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noStudents")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border print:rounded-none">
          <table id="month-grid" className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="sticky left-0 z-10 bg-muted p-1.5 text-right font-medium">{t("roll")}</th>
                <th className="sticky left-8 z-10 bg-muted p-1.5 text-left font-medium">{t("name")}</th>
                <th className="p-1 px-2 text-right font-medium">%</th>
                {keys.map((k) => (
                  <th key={k} className={cn("p-1 text-center font-medium", k === "leave" && "border-r")} title={ts(`status.${k.toUpperCase()}`)}>
                    {ts(`short.${k.toUpperCase()}`)}
                  </th>
                ))}
                {r.days.map((d) => (
                  <th key={d.date} className={cn("min-w-6 p-1 text-center font-normal tabular-nums", dim(d) && "bg-muted text-muted-foreground")} title={d.off?.kind === "holiday" ? d.off.title : undefined}>
                    {num(Number(d.date.slice(8)))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.rows.map((s) => (
                <tr key={s.enrollmentId} data-roll={s.roll} className={cn("border-b", s.left && "text-muted-foreground")}>
                  <td className="sticky left-0 z-10 bg-background p-1.5 text-right tabular-nums">{num(s.roll)}</td>
                  <td className="sticky left-8 z-10 bg-background p-1.5 whitespace-nowrap">
                    <Link href={`/admin/students/${s.id}`} className="hover:underline">
                      {bn ? s.nameBn : s.nameEn}
                    </Link>
                    {s.left && <span className="ml-1 text-[10px]">({t("left")})</span>}
                  </td>
                  <td className={cn("p-1 px-2 text-right font-medium tabular-nums", s.tally.rate !== null && s.tally.rate < 75 && "text-red-700 dark:text-red-400")}>
                    {s.tally.rate === null ? "—" : `${num(s.tally.rate)}%`}
                  </td>
                  {keys.map((k) => (
                    <td key={k} className={cn("p-1 text-center tabular-nums", k === "leave" && "border-r")}>
                      {num(s.tally[k])}
                    </td>
                  ))}
                  {s.statuses.map((st, i) => {
                    const d = r.days[i];
                    return (
                      <td key={d.date} className={cn("p-1 text-center", dim(d) ? "bg-muted text-muted-foreground" : st && CELL[st])}>
                        {st ? ts(`short.${st}`) : d.off ? "·" : ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 font-medium">
                <td className="sticky left-0 z-10 bg-muted p-1.5" />
                <td className="sticky left-8 z-10 bg-muted p-1.5 whitespace-nowrap">{t("presentPerDay")}</td>
                <td className="p-1 px-2 text-right tabular-nums">{r.overall.rate === null ? "—" : `${num(r.overall.rate)}%`}</td>
                {keys.map((k) => (
                  <td key={k} className={cn("p-1 text-center tabular-nums", k === "leave" && "border-r")}>
                    {num(r.overall[k])}
                  </td>
                ))}
                {r.days.map((d) => (
                  <td key={d.date} className={cn("p-1 text-center tabular-nums", dim(d) && "bg-muted")}>
                    {d.marked ? num(d.present) : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="hidden text-[9px] print:block">{t("legend")}</p>
    </div>
  );
}
