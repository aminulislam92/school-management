// /admin/lesson-plans/report?week=YYYY-MM-DD — the head teacher's view of one week (T15.6): per
// teacher, plans due, written, handed in, published, and how the classes went; lowest hand-in
// first. Each section's signed PDF of the week. Approvers only (lessonPlan.approve).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight, FileDown } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, isYmd, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { lessonPlanReport } from "@/server/lessons/lesson-plans";
import { handedInRate, weekStartOf } from "@/server/services/lesson-plan";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const COLS = ["due", "written", "handedIn", "published", "done", "partial", "notDone", "unmarked"] as const;

export default function LessonPlanReportPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}

async function Report({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("lessonPlan.approve");
  await connection(); // "this week"
  const t = await getTranslations("lessonPlans");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const asked = one((await searchParams).week);
  const thisWeek = weekStartOf(toDhakaYmd(new Date()));
  const saturday = weekStartOf(isYmd(asked) ? asked : thisWeek);
  const { sdb } = await getSchoolDb();
  const r = await lessonPlanReport(sdb, user, saturday);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const day = (ymd: string, opts: DateTimeFormatOptions) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { ...opts, timeZone: "UTC" });
  const href = (ymd: string) => `/admin/lesson-plans/report?week=${ymd}`;
  const num = (n: number) => format.number(n);

  return (
    <div className="max-w-6xl space-y-6">
      <Link href={`/admin/lesson-plans?week=${saturday}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("report.title")}</h1>
        <p className="text-sm text-muted-foreground">{r.mode === "WEEKLY" ? t("report.hintWeekly") : t("report.hintDaily")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href(addDays(saturday, -7))} aria-label={t("prevWeek")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}><ChevronLeft className="size-4" /></Link>
        <span id="week" className="min-w-48 text-center font-medium">
          {t("weekOf", { from: day(saturday, { day: "numeric", month: "short" }), to: day(addDays(saturday, 6), { day: "numeric", month: "short", year: "numeric" }) })}
        </span>
        <Link href={href(addDays(saturday, 7))} aria-label={t("nextWeek")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}><ChevronRight className="size-4" /></Link>
        {saturday !== thisWeek && <Link href={href(thisWeek)} className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("thisWeek")}</Link>}
      </div>

      {r.teachers.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("report.none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm" id="lesson-report">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">{t("report.teacher")}</th>
                {COLS.map((c) => <th key={c} className="px-2 py-2 text-right font-medium">{t(`report.cols.${c}`)}</th>)}
                <th className="px-3 py-2 text-right font-medium">{t("report.cols.rate")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {r.teachers.map((x) => {
                const rate = handedInRate(x);
                return (
                  <tr key={x.staffId} data-staff={x.staffId}>
                    <td className="px-3 py-2 font-medium">{name(x.staff)}</td>
                    {COLS.map((c) => <td key={c} className={cn("px-2 py-2 text-right tabular-nums", x[c] === 0 && "text-muted-foreground")}>{num(x[c])}</td>)}
                    <td className={cn("px-3 py-2 text-right font-medium tabular-nums", rate !== null && rate < 50 && "text-destructive", rate === 100 && "text-emerald-700 dark:text-emerald-400")}>
                      {rate === null ? "—" : `${num(rate)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {r.sections.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("report.pdfTitle")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("report.pdfHint")}</p>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2" id="lesson-report-pdfs">
            {r.sections.map((s) => (
              <a key={s.sectionId} href={`/api/pdf/lesson-plans?section=${s.sectionId}&week=${saturday}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
                <FileDown className="size-3.5" />
                {name(s.section.class)} — {s.section.name}
              </a>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
