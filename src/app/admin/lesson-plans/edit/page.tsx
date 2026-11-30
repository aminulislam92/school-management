// /admin/lesson-plans/edit?section=&subject=&kind=&date= — write or change one class plan (T15.2).
// Only for a pair this person may plan (a teacher: their own). A handed-in or published plan is
// shown read-only; a returned one shows the reviewer's note and can be changed again.
// `&copy=1` fills the form from the last plan before this one (copy from last week/day).
// Once a handed-in plan's day (or week) has begun: how the class went (T15.5).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, BookOpenCheck, Copy } from "lucide-react";
import { LessonPlanForm, TaughtForm } from "@/components/lessons/lesson-plan-forms";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, isYmd, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { markTaughtAction, saveLessonPlanAction } from "@/server/lessons/lesson-plan-actions";
import { lessonPlanSettings, planEditor } from "@/server/lessons/lesson-plans";
import { canEdit, canMarkTaught, LESSON_PLAN_KINDS, type LessonPlanKind, type LessonPlanStatus, planDate } from "@/server/services/lesson-plan";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const FIELDS = ["outcomes", "method", "materials", "assessment"] as const;

export default function LessonPlanEditPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
      <Editor searchParams={searchParams} />
    </Suspense>
  );
}

async function Editor({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("lessonPlan.write");
  const sp = await searchParams;
  const sectionId = Number(one(sp.section));
  const subjectId = Number(one(sp.subject));
  const kind = one(sp.kind) as LessonPlanKind;
  const asked = one(sp.date);
  if (!Number.isInteger(sectionId) || !Number.isInteger(subjectId) || !LESSON_PLAN_KINDS.includes(kind) || !isYmd(asked)) notFound();
  const date = planDate(kind, asked);
  const t = await getTranslations("lessonPlans");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const [ed, settings] = await Promise.all([planEditor(sdb, user, { sectionId, subjectId, kind, date }), lessonPlanSettings(sdb)]);
  if (!ed) notFound();
  await connection(); // "today"
  const today = toDhakaYmd(new Date());
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const day = (ymd: string, opts: DateTimeFormatOptions) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { ...opts, timeZone: "UTC" });
  const when = kind === "WEEKLY"
    ? t("weekOf", { from: day(date, { day: "numeric", month: "short" }), to: day(addDays(date, 6), { day: "numeric", month: "short", year: "numeric" }) })
    : day(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const plan = ed.plan;
  const status = (plan?.status ?? "DRAFT") as LessonPlanStatus;
  const editable = !plan || canEdit(status);
  const copying = one(sp.copy) === "1" && editable && ed.previous;
  const src = copying ? ed.previous : plan;
  const saved = { topic: src?.topic ?? "", outcomes: src?.outcomes ?? "", method: src?.method ?? "", materials: src?.materials ?? "", assessment: src?.assessment ?? "" };
  const self = `/admin/lesson-plans/edit?section=${sectionId}&subject=${subjectId}&kind=${kind}&date=${date}`;
  const back = `/admin/lesson-plans?week=${kind === "WEEKLY" ? date : asked}`;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={back} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="size-4" />
          {t("back")}
        </Link>
        {plan && (
          <Link href={`/admin/homework/new?plan=${plan.id}`} className={buttonVariants({ variant: "outline", size: "sm" })} id="lesson-plan-homework">
            <BookOpenCheck className="size-4" />
            {t("giveHomework")}
          </Link>
        )}
      </div>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{name(ed.slot.subject)} — {name(ed.slot.section.class)} {ed.slot.section.name}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{kind === "WEEKLY" ? t("kinds.WEEKLY") : t("kinds.DAILY")}: {when}</span>
          {plan && <Badge variant={status === "RETURNED" ? "destructive" : status === "PUBLISHED" ? "default" : "outline"} id="lesson-plan-status">{t(`statuses.${status}`)}</Badge>}
        </p>
      </div>

      {plan?.status === "RETURNED" && plan.reviewNote && (
        <div role="note" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" id="lesson-plan-review-note">
          <div className="font-medium">{t("returnedNote")}</div>
          <p className="whitespace-pre-line">{plan.reviewNote}</p>
        </div>
      )}

      {editable ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">{plan ? t("editTitle") : t("newTitle")}</CardTitle>
            {ed.previous && !copying && (
              <Link href={`${self}&copy=1`} className={buttonVariants({ variant: "outline", size: "sm" })} id="lesson-plan-copy">
                <Copy className="size-3.5" />
                {t("copyPrevious", { date: day(ed.previous.date.toISOString().slice(0, 10), { day: "numeric", month: "short" }) })}
              </Link>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {copying && <p className="rounded-md bg-muted p-2 text-sm" role="status">{t("copiedIn")}</p>}
            <LessonPlanForm
              action={saveLessonPlanAction}
              hidden={{ kind, date, sectionId, subjectId }}
              saved={saved}
              others={ed.otherSections.map((s) => ({ sectionId: s.sectionId, label: `${name(s.section.class)} — ${s.section.name}` }))}
              approval={settings.approval}
            />
          </CardContent>
        </Card>
      ) : (
        <Card id="lesson-plan-view">
          <CardHeader>
            <CardTitle className="text-base">{plan!.topic}</CardTitle>
            <p className="text-sm text-muted-foreground">{status === "SUBMITTED" ? t("lockedWaiting") : t("lockedPublished")}</p>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {FIELDS.filter((f) => plan![f]).map((f) => (
              <div key={f}>
                <div className="font-medium">{t(`fields.${f}`)}</div>
                <p className="whitespace-pre-line text-muted-foreground">{plan![f]}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {plan && canMarkTaught(status, date, today) && (
        <Card id="lesson-taught">
          <CardHeader>
            <CardTitle className="text-base">{t("taught.title")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("taught.hint")}</p>
          </CardHeader>
          <CardContent>
            <TaughtForm action={markTaughtAction} id={plan.id} saved={{ taught: plan.taught, note: plan.taughtNote }} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
