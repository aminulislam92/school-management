// /admin/homework — homework given (T15.7): a teacher's own section-subject pairs this year (an
// admin: all), newest due date first; open one to change it, add its file or take it back.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Paperclip, Plus } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { homeworkList } from "@/server/lessons/homework";
import { daysLeft } from "@/server/services/homework";

export default function HomeworkPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
      <List />
    </Suspense>
  );
}

async function List() {
  const user = await requirePermission("lessonPlan.write");
  await connection(); // "today"
  const t = await getTranslations("homework");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const rows = await homeworkList(sdb, user);
  const today = toDhakaYmd(new Date());
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <Link href="/admin/homework/new" className={buttonVariants({ size: "sm" })} id="homework-new"><Plus className="size-4" />{t("new")}</Link>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="homework-none">{t("none")}</p>
      ) : (
        <ul className="divide-y rounded-md border" id="homework-list">
          {rows.map((h) => {
            const due = h.dueDate.toISOString().slice(0, 10);
            const left = daysLeft(due, today);
            return (
              <li key={h.id}>
                <Link href={`/admin/homework/${h.id}`} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-muted/50", h.status === "CANCELLED" && "opacity-60")}>
                  <span className="font-medium">{h.title}</span>
                  {h.fileKey && <Paperclip className="size-3.5 text-muted-foreground" aria-label={t("hasFile")} />}
                  <span className="text-muted-foreground">{name(h.subject)} — {name(h.section.class)} {h.section.name}</span>
                  {h.checks.length > 0 && <span className="text-xs text-muted-foreground" data-checked>{t("checks.short", { done: h.checks.filter((c) => c.done).length, of: h.checks.length })}</span>}
                  <span className="ml-auto flex items-center gap-2 text-xs">
                    {h.status === "CANCELLED" ? <Badge variant="outline">{t("cancelled")}</Badge> : <Badge variant={left < 0 ? "outline" : left <= 1 ? "default" : "secondary"}>{left < 0 ? t("past") : t("dueIn", { n: left })}</Badge>}
                    <span className="text-muted-foreground">{format.dateTime(h.dueDate, { day: "numeric", month: "short", timeZone: "UTC" })}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
