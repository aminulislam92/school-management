// /admin/lesson-plans/review/[id] — one class plan for the reviewer (T15.3): the whole plan, then
// approve (→ published) or return with a note (→ the teacher changes it and hands it in again).
// A plan no longer waiting is shown with what was decided; "next" opens the next one waiting.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { LessonReviewForm } from "@/components/lessons/lesson-plan-forms";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { reviewLessonPlanAction } from "@/server/lessons/lesson-plan-actions";
import { planForReview } from "@/server/lessons/lesson-plans";

const FIELDS = ["outcomes", "method", "materials", "assessment"] as const;

export default function LessonPlanReviewOnePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
      <ReviewOne params={params} />
    </Suspense>
  );
}

async function ReviewOne({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("lessonPlan.approve");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const r = await planForReview(sdb, id);
  if (!r) notFound();
  const { plan, nextId } = r;
  const t = await getTranslations("lessonPlans");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const who = (a: { displayName: string | null; email: string | null; staff: { nameBn: string | null; nameEn: string } | null }) => (a.staff ? name(a.staff) : a.displayName || a.email || "—");
  const day = (ymd: string, opts: DateTimeFormatOptions) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { ...opts, timeZone: "UTC" });
  const at = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const ymd = plan.date.toISOString().slice(0, 10);
  const when = plan.kind === "WEEKLY"
    ? t("weekOf", { from: day(ymd, { day: "numeric", month: "short" }), to: day(addDays(ymd, 6), { day: "numeric", month: "short", year: "numeric" }) })
    : day(ymd, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/lesson-plans/review" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="size-4" />
          {t("review.backToList")}
        </Link>
        {nextId && (
          <Link href={`/admin/lesson-plans/review/${nextId}`} className={buttonVariants({ variant: "outline", size: "sm" })} id="lesson-review-next">
            {t("review.next")}
            <ArrowRight className="size-4" />
          </Link>
        )}
      </div>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{name(plan.subject)} — {name(plan.section.class)} {plan.section.name}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{t(`kinds.${plan.kind === "DAILY" ? "DAILY" : "WEEKLY"}`)}: {when}</span>
          <Badge variant={plan.status === "RETURNED" ? "destructive" : plan.status === "PUBLISHED" ? "default" : "outline"} id="lesson-review-status">{t(`statuses.${plan.status}`)}</Badge>
        </p>
        <p className="text-sm text-muted-foreground">
          {t("review.by", { name: who(plan.author) })}
          {plan.submittedAt && ` · ${t("review.handedIn", { at: at(plan.submittedAt) })}`}
        </p>
      </div>

      <Card id="lesson-review-plan">
        <CardHeader>
          <CardTitle className="text-base">{plan.topic}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {FIELDS.map((f) => (
            <div key={f}>
              <div className="font-medium">{t(`fields.${f}`)}</div>
              <p className="whitespace-pre-line text-muted-foreground">{plan[f] || "—"}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {plan.status === "SUBMITTED" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("review.decide")}</CardTitle>
          </CardHeader>
          <CardContent>
            <LessonReviewForm action={reviewLessonPlanAction} id={plan.id} />
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-md border p-3 text-sm" id="lesson-review-decided">
          {plan.reviewedBy && plan.reviewedAt ? t("review.decidedBy", { name: who(plan.reviewedBy), at: at(plan.reviewedAt) }) : t("review.notWaiting")}
          {plan.reviewNote && <p className="mt-1 whitespace-pre-line text-muted-foreground">{plan.reviewNote}</p>}
        </div>
      )}
    </div>
  );
}
