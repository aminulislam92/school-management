// /admin/lesson-plans?week=YYYY-MM-DD — class plans for one week (T15.2). A teacher sees their own
// section-subject pairs; an admin sees every pair that has a teacher this year. Each cell opens the
// editor. Weekly mode: one plan per pair per week; daily mode: one per school day the routine has
// that class. Approvers also get the school's choices, the plans waiting (T15.3) and the report
// (T15.6); a teacher gets the week's PDF of each of their sections (T15.6).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { BarChart3, ChevronLeft, ChevronRight, ClipboardCheck, FileDown, Plus } from "lucide-react";
import { cn } from "cn";
import { LessonSettingsForm } from "@/components/lessons/lesson-plan-forms";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, isYmd, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { saveLessonPlanSettingsAction } from "@/server/lessons/lesson-plan-actions";
import { waitingCount, weekBoard } from "@/server/lessons/lesson-plans";
import { type LessonPlanStatus, weekStartOf } from "@/server/services/lesson-plan";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function LessonPlansPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
      <LessonPlans searchParams={searchParams} />
    </Suspense>
  );
}

const STATUS_VARIANT: Record<LessonPlanStatus, "default" | "secondary" | "outline" | "destructive"> = {
  DRAFT: "outline", SUBMITTED: "secondary", RETURNED: "destructive", PUBLISHED: "default",
};

async function LessonPlans({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("lessonPlan.write");
  await connection(); // "this week"
  const t = await getTranslations("lessonPlans");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const asked = one((await searchParams).week);
  const today = toDhakaYmd(new Date());
  const saturday = weekStartOf(isYmd(asked) ? asked : today);
  const thisWeek = weekStartOf(today);
  const { sdb } = await getSchoolDb();
  const board = await weekBoard(sdb, user, saturday);
  const approver = can(user.roles, "lessonPlan.approve");
  const waiting = approver ? await waitingCount(sdb) : 0;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const day = (ymd: string, opts: DateTimeFormatOptions) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { ...opts, timeZone: "UTC" });
  const weekHref = (ymd: string) => `/admin/lesson-plans?week=${ymd}`;
  const editHref = (sectionId: number, subjectId: number, kind: string, date: string) => `/admin/lesson-plans/edit?section=${sectionId}&subject=${subjectId}&kind=${kind}&date=${date}`;
  const weekly = board.settings.mode === "WEEKLY";
  const sections = [...new Map(board.rows.map((r) => [r.sectionId, { sectionId: r.sectionId, section: r.section }])).values()];

  const cell = (href: string, plan: { status: string; topic: string; taught: string | null } | null, label?: string) => (
    <Link href={href} className="block rounded-md border border-dashed p-2 text-xs hover:bg-muted/50" data-plan-cell>
      {plan ? (
        <span className="flex flex-col gap-1">
          <span className="flex flex-wrap gap-1">
            <Badge variant={STATUS_VARIANT[plan.status as LessonPlanStatus]} className="w-fit">{t(`statuses.${plan.status}`)}</Badge>
            {plan.taught && <Badge variant={plan.taught === "DONE" ? "secondary" : "outline"} className="w-fit" data-taught={plan.taught}>{t(`taught.short.${plan.taught}`)}</Badge>}
          </span>
          <span className="line-clamp-2 text-foreground">{plan.topic}</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Plus className="size-3" />
          {label ?? t("write")}
        </span>
      )}
    </Link>
  );

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{weekly ? t("hintWeekly") : t("hintDaily")}{board.settings.approval ? ` ${t("hintApproval")}` : ""}</p>
        </div>
        {approver && (
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/lesson-plans/review" className={buttonVariants({ variant: waiting ? "default" : "outline", size: "sm" })} id="lesson-review-link">
              <ClipboardCheck className="size-4" />
              {t("review.link", { n: waiting })}
            </Link>
            <Link href={`/admin/lesson-plans/report?week=${saturday}`} className={buttonVariants({ variant: "outline", size: "sm" })} id="lesson-report-link">
              <BarChart3 className="size-4" />
              {t("report.link")}
            </Link>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={weekHref(addDays(saturday, -7))} aria-label={t("prevWeek")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronLeft className="size-4" />
        </Link>
        <span id="week" className="min-w-48 text-center font-medium">
          {t("weekOf", { from: day(saturday, { day: "numeric", month: "short" }), to: day(addDays(saturday, 6), { day: "numeric", month: "short", year: "numeric" }) })}
        </span>
        <Link href={weekHref(addDays(saturday, 7))} aria-label={t("nextWeek")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronRight className="size-4" />
        </Link>
        {saturday !== thisWeek && (
          <Link href={weekHref(thisWeek)} className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>{t("thisWeek")}</Link>
        )}
      </div>

      {!approver && sections.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm" id="lesson-week-pdfs">
          <span className="text-muted-foreground">{t("weekPdf")}:</span>
          {sections.map((s) => (
            <a key={s.sectionId} href={`/api/pdf/lesson-plans?section=${s.sectionId}&week=${saturday}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <FileDown className="size-3.5" />
              {name(s.section.class)} — {s.section.name}
            </a>
          ))}
        </div>
      )}

      {board.rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="lesson-plans-empty">{t("noSubjects")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm" id="lesson-plan-board">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">{t("classSubject")}</th>
                {weekly ? (
                  <th className="px-3 py-2 font-medium">{t("thisWeeksPlan")}</th>
                ) : (
                  board.days.map((d) => (
                    <th key={d.date} className={cn("px-2 py-2 font-medium", d.date === today && "text-primary")}>
                      {day(d.date, { weekday: "short", day: "numeric" })}
                    </th>
                  ))
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {board.rows.map((r) => (
                <tr key={`${r.sectionId}-${r.subjectId}`} className="align-top">
                  <td className="px-3 py-2">
                    <div className="font-medium">{name(r.section.class)} — {r.section.name}</div>
                    <div className="text-xs text-muted-foreground">{name(r.subject)} ({r.subject.code})</div>
                    {approver && <div className="text-xs text-muted-foreground">{name(r.staff)}</div>}
                  </td>
                  {weekly ? (
                    <td className="px-3 py-2">{cell(editHref(r.sectionId, r.subjectId, "WEEKLY", saturday), r.week)}</td>
                  ) : (
                    r.daily.map((d) => (
                      <td key={d.date} className="min-w-28 px-2 py-2">
                        {d.hasClass || d.plan ? cell(editHref(r.sectionId, r.subjectId, "DAILY", d.date), d.plan) : <span className="block p-2 text-xs text-muted-foreground">—</span>}
                      </td>
                    ))
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {approver && (
        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle className="text-base">{t("settings.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <LessonSettingsForm action={saveLessonPlanSettingsAction} saved={board.settings} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
