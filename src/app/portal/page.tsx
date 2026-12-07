// /portal — the portal's home (T5.13, T5.14): who is shown, today's attendance, this month's
// and this year's rate, what is owed, the newest result, and the notices meant for them.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { CalendarCheck, ChevronRight, FileText, Megaphone, Trophy, Wallet } from "lucide-react";
import { cn } from "cn";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { noticesFor } from "@/server/notices/notices";
import { toDhakaYmd } from "@/lib/dates";
import { requirePortal } from "@/server/portal/children";
import { portalSummary } from "@/server/portal/summary";
import { signedFileUrl } from "@/server/storage/signed-url";
import { NoChild } from "./_components/no-child";

export default function PortalHome() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const p = await requirePortal();
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portal");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  await connection(); // signed links use the current time
  const c = p.child;
  const now = new Date();
  const sum = await portalSummary(p, toDhakaYmd(now), now);
  const rate = (r: number | null | undefined) => (r === null || r === undefined ? "—" : `${format.number(r)}%`);
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const notices = await noticesFor(p.sdb, { kind: "family", classIds: c.classId ? [c.classId] : [], sectionIds: c.sectionId ? [c.sectionId] : [] }, 5);
  return (
    <div className="space-y-4">
      <Card id="child-card">
        <CardContent className="flex items-center gap-3 pt-6">
          {c.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- small, private, signed
            <img src={signedFileUrl(c.photoUrl) ?? ""} alt="" className="size-16 rounded-full object-cover" />
          ) : (
            <div className="flex size-16 items-center justify-center rounded-full bg-muted text-xl font-semibold">{(bn ? c.nameBn : c.nameEn).slice(0, 1)}</div>
          )}
          <div className="min-w-0">
            <p className="text-lg font-semibold">{bn ? c.nameBn : c.nameEn}</p>
            <p className="text-sm text-muted-foreground">{bn ? c.nameEn : c.nameBn}</p>
            <p className="text-sm">
              {c.className ? t("classLine", { cls: bn ? c.className.bn : c.className.en, section: c.sectionName ?? "", roll: c.roll ?? 0 }) : t("noClass")}
              <span className="ml-2 font-mono text-xs text-muted-foreground">{c.studentCode}</span>
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3" id="summary">
        <Link href="/portal/attendance" className="rounded-lg border p-3 hover:bg-muted/50" data-tile="today">
          <div className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarCheck className="size-3.5" />{t("today")}</div>
          <div className={cn("text-lg font-semibold", sum.today === "ABSENT" && "text-destructive", (sum.today === "PRESENT" || sum.today === "LATE") && "text-emerald-700 dark:text-emerald-400")}>
            {sum.today ? t(`marks.${sum.today}`) : sum.todayOff ? t("dayOff") : t("notTaken")}
          </div>
        </Link>
        <Link href="/portal/attendance" className="rounded-lg border p-3 hover:bg-muted/50" data-tile="rate">
          <div className="text-xs text-muted-foreground">{t("thisMonth")}</div>
          <div className={cn("text-lg font-semibold tabular-nums", sum.month?.rate != null && sum.month.rate < 75 && "text-destructive")}>{rate(sum.month?.rate)}</div>
          <div className="text-xs text-muted-foreground">{t("thisYear", { rate: rate(sum.session?.rate) })}</div>
        </Link>
        {sum.dues && (
          <Link href="/portal/fees" className="rounded-lg border p-3 hover:bg-muted/50" data-tile="dues">
            <div className="flex items-center gap-1 text-xs text-muted-foreground"><Wallet className="size-3.5" />{t("dues")}</div>
            <div className={cn("text-lg font-semibold tabular-nums", Number(sum.dues.due) > 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>{Number(sum.dues.due) > 0 ? taka(sum.dues.due) : t("noDues")}</div>
            {sum.dues.months > 0 && <div className="text-xs text-muted-foreground">{t("duesMonths", { n: sum.dues.months })}</div>}
          </Link>
        )}
        <Link href={sum.latest ? `/portal/results/${sum.latest.resultId}` : "/portal/results"} className="rounded-lg border p-3 hover:bg-muted/50" data-tile="result">
          <div className="flex items-center gap-1 text-xs text-muted-foreground"><Trophy className="size-3.5" />{t("latestResult")}</div>
          {sum.latest ? (
            <>
              <div className="text-lg font-semibold tabular-nums">{sum.latest.graded ? `GPA ${format.number(sum.latest.gpa, { minimumFractionDigits: 2 })}` : "—"} <span className="text-sm">{sum.latest.letter}</span></div>
              <div className="truncate text-xs text-muted-foreground">{sum.latest.kind === "FINAL" ? t("final") : sum.latest.exam}{sum.latest.merit ? ` · ${t("merit", { n: sum.latest.merit })}` : ""}</div>
            </>
          ) : (
            <div className="text-sm text-muted-foreground">{t("noResult")}</div>
          )}
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Link href="/portal/routine" className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50" id="to-routine">
          {t("routineLink")}<ChevronRight className="size-4" />
        </Link>
        {p.features.has("exams") && (
          <Link href="/portal/exam-routine" className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50" id="to-exam-routine">
            {t("examRoutineLink")}<ChevronRight className="size-4" />
          </Link>
        )}
        {p.features.has("lessonplan") && (
          <Link href="/portal/lesson-plans" className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50" id="to-lesson-plans">
            {t("lessonPlansLink")}<ChevronRight className="size-4" />
          </Link>
        )}
        {p.features.has("lessonplan") && (
          <Link href="/portal/homework" className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50" id="to-homework">
            {t("homeworkLink")}<ChevronRight className="size-4" />
          </Link>
        )}
        {p.features.has("transport") && (
          <Link href="/portal/transport" className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50" id="to-transport">
            {t("transportLink")}<ChevronRight className="size-4" />
          </Link>
        )}
        {p.features.has("library") && (
          <Link href="/portal/library" className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50" id="to-library">
            {t("libraryLink")}<ChevronRight className="size-4" />
          </Link>
        )}
        <Link href="/portal/profile" className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted/50" id="to-profile">
          {t("profileLink")}<ChevronRight className="size-4" />
        </Link>
      </div>

      <Card id="portal-notices">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Megaphone className="size-4" />{t("noticesTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {notices.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noNotices")}</p>
          ) : (
            <ul className="divide-y text-sm">
              {notices.map((n) => (
                <li key={n.id} className="py-2">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{n.title}</span>
                      <span className="text-xs text-muted-foreground">{format.dateTime(n.publishedAt!, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</span>
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{n.body}</p>
                    {n.attachmentUrl && (
                      <a href={signedFileUrl(n.attachmentUrl) ?? "#"} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 underline">
                        <FileText className="size-4" />{t("pdf")}
                      </a>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
