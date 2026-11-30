// /portal/lesson-plans?week=YYYY-MM-DD — the chosen child's class plans for a week (T15.4): only
// published ones, of the child's section this year; the whole plan or only the topic and
// outcomes, as the school decides. Week by week (Saturday to Friday).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, isYmd, toDhakaYmd } from "@/lib/dates";
import { familyWeekPlans } from "@/server/lessons/lesson-plans";
import { requirePortal } from "@/server/portal/children";
import { weekStartOf } from "@/server/services/lesson-plan";
import { NoChild } from "../_components/no-child";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const FIELDS = ["outcomes", "method", "materials", "assessment"] as const;

export default function PortalLessonPlansPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Plans searchParams={searchParams} />
    </Suspense>
  );
}

async function Plans({ searchParams }: { searchParams: SearchParams }) {
  const p = await requirePortal("lessonplan");
  if (!p.child) return <NoChild />;
  await connection(); // "this week"
  const t = await getTranslations("portal.lessonPlans");
  const tf = await getTranslations("lessonPlans.fields");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const c = p.child;
  if (!c.sectionId) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noClass")}</p>;
  const asked = one((await searchParams).week);
  const thisWeek = weekStartOf(toDhakaYmd(new Date()));
  const saturday = weekStartOf(isYmd(asked) ? asked : thisWeek);
  const { plans } = await familyWeekPlans(p.sdb, c.sectionId, saturday);
  const day = (ymd: string, opts: DateTimeFormatOptions) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { ...opts, timeZone: "UTC" });
  const weekHref = (ymd: string) => `/portal/lesson-plans?week=${ymd}`;
  const subjects = [...new Map(plans.map((x) => [x.subject.code, x.subject])).values()];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={weekHref(addDays(saturday, -7))} aria-label={t("prevWeek")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronLeft className="size-4" />
        </Link>
        <span id="week" className="min-w-40 text-center text-sm font-medium">
          {t("weekOf", { from: day(saturday, { day: "numeric", month: "short" }), to: day(addDays(saturday, 6), { day: "numeric", month: "short", year: "numeric" }) })}
        </span>
        <Link href={weekHref(addDays(saturday, 7))} aria-label={t("nextWeek")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronRight className="size-4" />
        </Link>
        {saturday !== thisWeek && <Link href={weekHref(thisWeek)} className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("thisWeek")}</Link>}
      </div>
      {plans.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="portal-plans-none">{t("none")}</p>
      ) : (
        subjects.map((s) => (
          <Card key={s.code} data-subject={s.code}>
            <CardHeader>
              <CardTitle className="text-base">{bn ? s.nameBn || s.nameEn : s.nameEn}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {plans.filter((x) => x.subject.code === s.code).map((x) => (
                <div key={x.id} className="space-y-1" data-plan>
                  <div className="text-xs text-muted-foreground">{x.kind === "WEEKLY" ? t("wholeWeek") : day(x.date, { weekday: "long", day: "numeric", month: "short" })}</div>
                  <div className="font-medium">{x.topic}</div>
                  {FIELDS.filter((f) => x[f]).map((f) => (
                    <div key={f}>
                      <span className="text-xs font-medium">{tf(f)}: </span>
                      <span className="whitespace-pre-line text-muted-foreground">{x[f]}</span>
                    </div>
                  ))}
                </div>
              ))}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
