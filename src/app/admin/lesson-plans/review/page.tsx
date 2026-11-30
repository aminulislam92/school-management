// /admin/lesson-plans/review — class plans waiting for approval (T15.3), oldest hand-in first.
// Approvers only (lessonPlan.approve). Each opens the plan with approve / return.
import { Suspense } from "react";
import Link from "next/link";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { waitingPlans } from "@/server/lessons/lesson-plans";

export default function LessonPlanReviewPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
      <Waiting />
    </Suspense>
  );
}

async function Waiting() {
  await requirePermission("lessonPlan.approve");
  const t = await getTranslations("lessonPlans");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const rows = await waitingPlans(sdb);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const who = (a: { displayName: string | null; email: string | null; staff: { nameBn: string | null; nameEn: string } | null }) => (a.staff ? name(a.staff) : a.displayName || a.email || "—");
  const day = (ymd: string, opts: DateTimeFormatOptions) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { ...opts, timeZone: "UTC" });
  const when = (kind: string, date: Date) => {
    const ymd = date.toISOString().slice(0, 10);
    return kind === "WEEKLY"
      ? t("weekOf", { from: day(ymd, { day: "numeric", month: "short" }), to: day(addDays(ymd, 6), { day: "numeric", month: "short" }) })
      : day(ymd, { weekday: "short", day: "numeric", month: "short" });
  };

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/admin/lesson-plans" className={buttonVariants({ variant: "ghost", size: "sm" })}>
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("review.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("review.hint")}</p>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="lesson-review-empty">{t("review.none")}</p>
      ) : (
        <ul className="divide-y rounded-md border" id="lesson-review-list">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/lesson-plans/review/${r.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-muted/50">
                <span className="font-medium">{name(r.subject)} — {name(r.section.class)} {r.section.name}</span>
                <span className="text-muted-foreground">{when(r.kind, r.date)}</span>
                <span className="w-full truncate text-muted-foreground sm:w-auto sm:flex-1">{r.topic}</span>
                <span className="text-xs text-muted-foreground">
                  {who(r.author)}
                  {r.submittedAt && ` · ${format.dateTime(r.submittedAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
