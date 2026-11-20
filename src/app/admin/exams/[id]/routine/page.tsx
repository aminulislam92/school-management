// /admin/exams/12/routine — the exam routine (ADMIN, T9.2): the usual sitting, dates and own
// sittings per subject across every class, the grid (dates × classes) with its warnings, the
// PDF, and publishing it as a notice. Only subjects with "in the routine" on (T9.1) appear.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowLeft, FileDown } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { dateOnly } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { publishRoutineNoticeAction, saveExamSittingAction, saveRoutineAction } from "@/server/exams/routine-actions";
import { examRoutine } from "@/server/exams/routine";
import { clockLabel, type RoutineItem, type RoutineWarning } from "@/server/services/exam-routine";
import { PublishForm, RoutineForm, SittingForm } from "./routine-forms";

type Params = Promise<{ id: string }>;

export default function ExamRoutinePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-6xl" />}>
      <ExamRoutineView params={params} />
    </Suspense>
  );
}

async function ExamRoutineView({ params }: { params: Params }) {
  await requirePermission("exam.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const data = await examRoutine(sdb, id);
  if (!data) notFound();
  const t = await getTranslations("examRoutine");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const day = (ymd: string) => format.dateTime(dateOnly(ymd), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const short = (ymd: string) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "short", timeZone: "UTC" });
  const clock = (hhmm: string) => clockLabel(hhmm, bn);
  const { exam, classes, routine, off } = data;
  const className = new Map(classes.map((c) => [c.id, name(c)]));
  const usual = exam.startTime && exam.endTime ? `${clock(exam.startTime)} – ${clock(exam.endTime)}` : null;
  const rows = data.subjects.map((s) => ({
    subjectId: s.subjectId, code: s.code, name: name(s),
    classes: s.classIds.map((c) => className.get(c) ?? "").join(", "),
    date: s.mixedDate ? "" : (s.date ?? ""), mixedDate: s.mixedDate,
    start: s.mixedTime ? "" : (s.start ?? ""), end: s.mixedTime ? "" : (s.end ?? ""), mixedTime: s.mixedTime,
  }));
  const warning = (w: RoutineWarning) => {
    const cls = className.get(w.classId) ?? "";
    switch (w.kind) {
      case "clash": return t("warn.clash", { cls, date: short(w.date), a: w.codes[0], b: w.codes[1] });
      case "offDay": {
        const o = off[w.date];
        return t("warn.offDay", { cls, date: short(w.date), code: w.code, why: o?.kind === "holiday" ? o.title : t("weeklyOff") });
      }
      case "outside": return t("warn.outside", { cls, date: short(w.date), code: w.code });
      case "undated": return t("warn.undated", { cls, code: w.code });
      case "badTime": return t("warn.badTime", { cls, code: w.code });
    }
  };
  const cell = (items: RoutineItem[] | undefined) =>
    !items?.length ? <span className="text-muted-foreground">—</span> : (
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.id}>
            <span className="font-medium">{name(i)}</span> <span className="text-xs text-muted-foreground">({i.code})</span>
            {i.irregularOnly && <span className="ml-1 rounded bg-muted px-1 text-[0.65rem]">{t("irregularShort")}</span>}
            {i.own && i.start && i.end && <div className="text-xs text-primary">{clock(i.start)} – {clock(i.end)}</div>}
          </li>
        ))}
      </ul>
    );
  const undatedAny = classes.some((c) => routine.undated[c.id]?.length);

  return (
    <div className="max-w-6xl space-y-6">
      <div className="space-y-1">
        <Link href={`/admin/exams/${exam.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          {exam.name}
        </Link>
        <h1 className="text-xl font-semibold">{t("title")} — {exam.name}</h1>
        <p className="text-sm text-muted-foreground">
          {exam.session}
          {exam.startDate && exam.endDate && ` · ${short(exam.startDate)} – ${short(exam.endDate)}`}
          {usual && ` · ${t("usual")}: ${usual}`}
        </p>
      </div>

      {data.subjects.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="routine-none">{t("noSubjects")}</p>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">{t("sittingTitle")}</CardTitle></CardHeader>
              <CardContent>
                <SittingForm action={saveExamSittingAction.bind(null, exam.id)} start={exam.startTime ?? ""} end={exam.endTime ?? ""} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">{t("shareTitle")}</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <a href={`/api/pdf/exam-routine/${exam.id}`} target="_blank" rel="noopener" className={cn(buttonVariants({ size: "sm" }), routine.dates.length === 0 && "pointer-events-none opacity-50")} id="routine-pdf" aria-disabled={routine.dates.length === 0}>
                  <FileDown className="size-3.5" />
                  {t("pdf")}
                </a>
                <PublishForm action={publishRoutineNoticeAction.bind(null, exam.id)} disabled={routine.dates.length === 0} />
              </CardContent>
            </Card>
          </div>

          {routine.warnings.length > 0 && (
            <Card className="border-amber-300 dark:border-amber-700" id="routine-warnings">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="size-4" />
                  {t("warningsTitle", { n: routine.warnings.length })}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {routine.warnings.map((w, i) => <li key={i} data-warning={w.kind}>{warning(w)}</li>)}
                </ul>
              </CardContent>
            </Card>
          )}

          <Card className="min-w-0">
            <CardHeader><CardTitle className="text-base">{t("gridTitle")}</CardTitle></CardHeader>
            <CardContent>
              {routine.dates.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noDates")}</p>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-sm" id="routine-grid">
                    <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t("date")}</th>
                        {classes.map((c) => <th key={c.id} className="px-3 py-2 font-medium">{name(c)}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {routine.dates.map((d) => (
                        <tr key={d.date} data-date={d.date} className={cn("align-top", off[d.date] && "bg-amber-50 dark:bg-amber-950/30")}>
                          <td className="px-3 py-2 whitespace-nowrap">{day(d.date)}</td>
                          {classes.map((c) => <td key={c.id} className="px-3 py-2">{cell(d.cells[c.id])}</td>)}
                        </tr>
                      ))}
                      {undatedAny && (
                        <tr className="align-top text-muted-foreground" data-date="undated">
                          <td className="px-3 py-2">{t("undated")}</td>
                          {classes.map((c) => <td key={c.id} className="px-3 py-2">{cell(routine.undated[c.id])}</td>)}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader><CardTitle className="text-base">{t("bulkTitle")}</CardTitle></CardHeader>
            <CardContent>
              <RoutineForm action={saveRoutineAction.bind(null, exam.id)} rows={rows} min={exam.startDate ?? undefined} max={exam.endDate ?? undefined} />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
