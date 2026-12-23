// /admin/results/[batchId]?section=12 — one processed result to review (US-7.5): numbers at a
// glance, every student with merit, GPA and failed subjects (open a row for the subjects).
// ADMIN: publish now or at a set time (T4.9a) / take back; for a weighted final result, leave an exam out for a student who
// was absent in it (then process again). Admin and class teacher: a remark on each student while not published.
// A class teacher sees only their own section, and changes nothing else.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowLeft, Cog, FileText, Table2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { personName } from "@/server/fees/reports";
import { defaultPublishTime, publishState, toDhakaInput } from "@/server/results/publish-time";
import { addAdjustmentAction, publishBatchAction, removeAdjustmentAction, rescheduleBatchAction, saveRemarkAction, sendResultSmsAction, setBatchWebsiteAction, unpublishBatchAction } from "@/server/results/review-actions";
import { publicResultsSettings } from "@/server/results/public-results";
import type { SchoolDb } from "@/server/db/school-db";
import { resultSmsSummary } from "@/server/sms/auto";
import { batchDetail, type BatchDetail } from "@/server/results/review";
import { AdjustForm, RemoveAdjustment } from "./adjust-form";
import { PublishForm, RescheduleForm, ResultSmsForm, UnpublishForm, WebsiteForm } from "./publish-controls";
import { RemarkForm } from "./remark-form";

type Params = Promise<{ batchId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ResultReviewPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const t = await getTranslations("resultReview");
  return (
    <div className="space-y-6">
      <Link href="/admin/results" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <Suspense fallback={<Skeleton className="h-[32rem] w-full max-w-5xl" />}>
        <Review params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Review({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const user = await requirePermission("result.review");
  const t = await getTranslations("resultReview");
  const ts = await getTranslations("resultSheets");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const { sdb } = await getSchoolDb();
  const id = Number((await params).batchId);
  const sp = await searchParams;
  const d = Number.isInteger(id) ? await batchDetail(sdb, user, id, Number(one(sp.section)) || undefined) : null;
  if (!d) notFound();
  const { batch, summary } = d;
  await connection();
  const now = new Date();
  const state = publishState(batch, now);
  const when = (x: Date | null) => (x ? format.dateTime(x, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) : "—");
  const num = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  const failed = summary.students - summary.passed;
  const publisher = batch.publishedBy ? personName(batch.publishedBy) : null;
  const missing = d.results.some((r) => r.details.subjects.some((s) => s.missing));
  const mayPublish = can(user.roles, "result.publish");
  const search = mayPublish ? await publicResultsSettings(sdb) : null;
  const mayAdjust = d.weights !== null && batch.status !== "PUBLISHED" && can(user.roles, "result.process");

  // Adjustments saved but not yet in this snapshot (or taken off since) → process again.
  const inSnapshot = new Set(d.results.flatMap((r) => r.details.subjects.flatMap((s) => (s.leftOut ?? []).map((e) => `${r.enrollment.id}:${s.key}:${e}`))));
  const saved = new Set(d.adjustments.map((a) => `${a.enrollmentId}:${a.subjectId}:${a.examId}`));
  const stale = d.weights !== null && (inSnapshot.size !== saved.size || [...saved].some((k) => !inSnapshot.has(k)));
  const examName = (eid: number) => d.weights?.find((w) => w.examId === eid)?.exam ?? String(eid);
  const sectionHref = (sid?: number) => `/admin/results/${batch.id}${sid ? `?section=${sid}` : ""}`;

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold" id="review-title">
            {name(batch.class)} · {batch.kind === "FINAL" ? t("final") : batch.exam?.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {batch.session.name} · {t("processedOn", { when: when(batch.processedAt) })}
            {d.weights && ` · ${d.weights.map((w) => `${w.exam} ${num(w.weight)}%`).join(" + ")}`}
          </p>
        </div>
        <Badge variant={state === "PUBLISHED" ? "default" : state === "SCHEDULED" ? "outline" : "secondary"} id="review-status">{t(`statuses.${state}`)}</Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" id="summary">
        {[
          { k: "students", v: format.number(summary.students) },
          { k: "passed", v: format.number(summary.passed) },
          { k: "failed", v: format.number(failed), bad: failed > 0 },
          { k: "passRate", v: summary.students ? format.number(summary.passed / summary.students, { style: "percent", maximumFractionDigits: 1 }) : "—" },
        ].map((x) => (
          <div key={x.k} className="rounded-lg border p-3" data-tile={x.k}>
            <div className="text-xs text-muted-foreground">{t(`tiles.${x.k}`)}</div>
            <div className={cn("text-xl font-semibold tabular-nums", x.bad && "text-destructive")}>{x.v}</div>
          </div>
        ))}
      </div>
      {summary.aPlus > 0 && <p className="text-sm text-muted-foreground">{t("aPlus", { n: summary.aPlus })}</p>}

      {mayPublish && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("publishTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {state === "SCHEDULED" ? (
              <>
                <p className="text-sm" id="scheduled-info">{t("scheduledInfo", { when: when(batch.publishedAt), by: publisher ? name(publisher) : "—" })}</p>
                <RescheduleForm action={rescheduleBatchAction.bind(null, batch.id)} current={toDhakaInput(batch.publishedAt!)} />
                <ResultSmsBox sdb={sdb} batchId={batch.id} scheduled />
                <UnpublishForm key="scheduled" action={unpublishBatchAction.bind(null, batch.id)} scheduled />
              </>
            ) : state === "PUBLISHED" ? (
              <>
                <p className="text-sm" id="published-info">{t("publishedInfo", { when: when(batch.publishedAt), by: publisher ? name(publisher) : "—" })}</p>
                <ResultSmsBox sdb={sdb} batchId={batch.id} scheduled={false} />
                <UnpublishForm key="published" action={unpublishBatchAction.bind(null, batch.id)} scheduled={false} />
              </>
            ) : stale ? (
              <p className="text-sm text-amber-700 dark:text-amber-400">{t("staleNoPublish")}</p>
            ) : (
              <PublishForm action={publishBatchAction.bind(null, batch.id)} failed={failed} missing={missing} defaultAt={defaultPublishTime(now)} />
            )}
            <WebsiteForm action={setBatchWebsiteAction.bind(null, batch.id)} onWebsite={batch.onWebsite} searchOn={search?.on ?? false} lookups={batch.webLookups} />
          </CardContent>
        </Card>
      )}

      {stale && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/50 p-3 text-sm" id="stale">
          <AlertTriangle className="size-4 text-amber-600" />
          {t("stale")}{" "}
          <Link href={`/admin/results/process?session=${batch.sessionId}&class=${batch.classId}&what=final`} className="inline-flex items-center gap-1 underline">
            <Cog className="size-3.5" />
            {t("processAgain")}
          </Link>
        </p>
      )}

      {d.results.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <a href={`/api/pdf/marksheets/${batch.id}${d.shownSection ? `?section=${d.shownSection}` : ""}`} target="_blank" rel="noopener" id="marksheets-pdf" className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm hover:bg-muted">
            <FileText className="size-4" />
            {d.shownSection ? t("marksheetsSection", { section: d.sections.find((x) => x.id === d.shownSection)?.name ?? "" }) : t("marksheets")}
          </a>
          <Link href={`/admin/results/${batch.id}/tabulation${d.shownSection ? `?section=${d.shownSection}` : ""}`} id="to-sheets" className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm hover:bg-muted">
            <Table2 className="size-4" />
            {ts("toSheets")}
          </Link>
        </div>
      )}

      {d.sections.length > 1 && (
        <nav className="flex flex-wrap gap-2 text-sm" aria-label={t("section")} id="section-filter">
          <Link href={sectionHref()} className={cn("rounded-md border px-2.5 py-1", !d.shownSection && "bg-muted font-medium")}>{t("allSections")}</Link>
          {d.sections.map((s) => (
            <Link key={s.id} href={sectionHref(s.id)} className={cn("rounded-md border px-2.5 py-1", d.shownSection === s.id && "bg-muted font-medium")}>{s.name}</Link>
          ))}
        </nav>
      )}

      {d.results.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noStudents")}</p>
      ) : (
        <div className="rounded-md border" id="results">
          <div className="hidden grid-cols-[3rem_3rem_1fr_5rem_4rem_4rem_7rem] gap-2 border-b px-3 py-2 text-xs font-medium text-muted-foreground md:grid">
            <span>{t("merit")}</span>
            <span>{t("roll")}</span>
            <span>{t("student")}</span>
            <span className="text-right">{t("total")}</span>
            <span className="text-right">{t("gpa")}</span>
            <span>{t("grade")}</span>
            <span>{t("outcome")}</span>
          </div>
          {d.results.map((r) => (
            <StudentRow key={r.id} r={r} d={d} t={t} num={num} name={name} examName={examName} mayAdjust={mayAdjust} />
          ))}
        </div>
      )}
    </div>
  );
}

type Row = BatchDetail["results"][number];
type T = Awaited<ReturnType<typeof getTranslations<"resultReview">>>;

function StudentRow({ r, d, t, num, name, examName, mayAdjust }: { r: Row; d: BatchDetail; t: T; num: (n: number) => string; name: (x: { nameBn: string | null; nameEn: string }) => string; examName: (id: number) => string; mayAdjust: boolean }) {
  const failedNames = r.details.subjects.filter((s) => s.failed && s.kind !== "EXTRA").map((s) => s.code);
  const hasHighest = r.details.subjects.some((s) => s.highest != null); // processed since T4.20
  const att = r.details.attendance;
  return (
    <details className="border-b last:border-b-0" data-result={r.enrollment.student.studentCode}>
      <summary className="grid cursor-pointer grid-cols-[3rem_1fr_auto] gap-2 px-3 py-2 text-sm hover:bg-muted/50 md:grid-cols-[3rem_3rem_1fr_5rem_4rem_4rem_7rem]">
        <span className="tabular-nums">{num(r.meritPosition ?? 0)}</span>
        <span className="hidden tabular-nums md:inline">{num(r.enrollment.roll)}</span>
        <span className="min-w-0">
          <span className="font-medium">{name(r.enrollment.student)}</span>{" "}
          <span className="text-xs text-muted-foreground">
            {r.enrollment.section.name} · <span className="font-mono">{r.enrollment.student.studentCode}</span>
            <span className="md:hidden"> · {t("rollN", { n: r.enrollment.roll })}</span>
          </span>
        </span>
        <span className="hidden text-right tabular-nums md:inline">{num(r.totalMarks)}</span>
        <span className="text-right tabular-nums">{r.details.graded ? num(r.gpa) : "—"}</span>
        <span className="hidden md:inline">{r.letterGrade || "—"}</span>
        <span className="col-span-3 md:col-span-1">
          {r.isPassed ? (
            <span className="text-emerald-700 dark:text-emerald-400">{t("pass")}</span>
          ) : (
            <span className="text-destructive" title={failedNames.join(", ")}>{t("failIn", { n: r.failedSubjects })}</span>
          )}
        </span>
      </summary>
      <div className="space-y-2 overflow-x-auto bg-muted/20 px-3 pb-3 pt-1">
        <a href={`/api/pdf/marksheet/${r.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline" data-marksheet={r.id}>
          <FileText className="size-3.5" />
          {t("marksheet")}
        </a>
        {att && (
          <p className="text-xs text-muted-foreground" data-attendance>
            {t("attendanceLine", { attended: att.attended, days: att.days, rate: att.rate ?? 0, hasRate: att.rate === null ? "no" : "yes" })}
          </p>
        )}
        <table className="w-full min-w-[34rem] text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="text-left">
              <th className="py-1 font-medium">{t("subject")}</th>
              <th className="py-1 text-right font-medium">{t("marks")}</th>
              <th className="py-1 text-right font-medium">%</th>
              {hasHighest && <th className="py-1 text-right font-medium">{t("highest")}</th>}
              <th className="py-1 pl-3 font-medium">{t("grade")}</th>
              <th className="py-1 font-medium">{t("note")}</th>
            </tr>
          </thead>
          <tbody>
            {r.details.subjects.map((s) => (
              <tr key={s.key} className={cn("border-t", s.failed && s.kind !== "EXTRA" && "text-destructive", s.kind === "EXTRA" && "text-muted-foreground")} data-subject={s.code}>
                <td className="py-1">
                  {name(s)} <span className="font-mono text-xs text-muted-foreground">{s.code}</span>
                  {s.kind === "FOURTH" && <span className="ml-1 text-xs text-muted-foreground">({t("fourth")})</span>}
                  {s.kind === "EXTRA" && <span className="ml-1 text-xs text-amber-700 dark:text-amber-400">({t("notCounted")})</span>}
                </td>
                <td className="py-1 text-right tabular-nums">{num(s.obtained)} / {num(s.full)}</td>
                <td className="py-1 text-right tabular-nums">{num(s.percent)}</td>
                {hasHighest && <td className="py-1 text-right tabular-nums text-muted-foreground">{s.highest != null ? num(s.highest) : "—"}</td>}
                <td className="py-1 pl-3">{s.letter ?? "—"}</td>
                <td className="py-1 text-xs">
                  {s.absent ? t("absent") : s.missing ? t("missing") : s.failedParts.length ? t("failedParts", { parts: s.failedParts.map((p) => t(`parts.${p}`)).join(", ") }) : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.weights && <Absences r={r} d={d} t={t} examName={examName} mayAdjust={mayAdjust} />}
        {d.canRemark ? (
          <RemarkForm action={saveRemarkAction.bind(null, d.batch.id, r.enrollment.id)} initial={r.remark ?? ""} />
        ) : r.remark ? (
          <p className="rounded-md border p-2 text-sm whitespace-pre-line" data-remark>
            <span className="block text-xs font-medium text-muted-foreground">{t("remark")}</span>
            {r.remark}
          </p>
        ) : null}
      </div>
    </details>
  );
}

/** Weighted results: each exam this student was absent in, and what the admin decided. */
function Absences({ r, d, t, examName, mayAdjust }: { r: Row; d: BatchDetail; t: T; examName: (id: number) => string; mayAdjust: boolean }) {
  const items = r.details.subjects.flatMap((s) => {
    const absentIn = Object.entries(s.perExam ?? {}).filter(([, papers]) => papers.some((p) => p.absent)).map(([eid]) => Number(eid));
    const examIds = [...new Set([...absentIn, ...(s.leftOut ?? []), ...d.adjustments.filter((a) => a.enrollmentId === r.enrollment.id && String(a.subjectId) === s.key).map((a) => a.examId)])];
    return examIds.map((examId) => ({ s, examId, adj: d.adjustments.find((a) => a.enrollmentId === r.enrollment.id && String(a.subjectId) === s.key && a.examId === examId) }));
  });
  if (items.length === 0) return null;
  return (
    <div className="space-y-1.5 rounded-md border p-2" data-absences>
      <p className="text-xs font-medium">{t("absencesTitle")}</p>
      <ul className="space-y-1.5 text-xs">
        {items.map(({ s, examId, adj }) => (
          <li key={`${s.key}:${examId}`} className="flex flex-wrap items-center gap-2">
            <span>{t("absentIn", { subject: s.code, exam: examName(examId) })}</span>
            {adj ? (
              <>
                <Badge variant="outline">{t("leftOut", { reason: adj.reason })}</Badge>
                {mayAdjust && <RemoveAdjustment action={removeAdjustmentAction.bind(null, d.batch.id, adj.id)} />}
              </>
            ) : mayAdjust ? (
              <AdjustForm action={addAdjustmentAction.bind(null, d.batch.id)} enrollmentId={r.enrollment.id} subjectKey={s.key} examId={examId} exam={examName(examId)} />
            ) : (
              <span className="text-muted-foreground">{t("countedZero")}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The guardians' result SMS so far (T5.8), and "send to the rest". */
async function ResultSmsBox({ sdb, batchId, scheduled }: { sdb: SchoolDb; batchId: number; scheduled: boolean }) {
  const t = await getTranslations("autoSms");
  const s = await resultSmsSummary(sdb, batchId);
  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm" id="result-sms">
      <p className="font-medium">{t("resultTitle")}</p>
      {!s.on ? (
        <p className="text-muted-foreground">{t("resultOff")}</p>
      ) : (
        <>
          <p className="tabular-nums" id="result-sms-counts">{s.total ? t("resultCounts", { queued: s.queued, sent: s.sent, delivered: s.delivered, failed: s.failed }) : t("resultNone")}</p>
          {scheduled && s.queued > 0 && <p className="text-xs text-muted-foreground">{t("resultWaits")}</p>}
          <ResultSmsForm action={sendResultSmsAction.bind(null, batchId)} />
        </>
      )}
    </div>
  );
}
