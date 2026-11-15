// /admin/board-exams?exam=SSC&year=2027&kind=&stage=&fee=&q= — the irregular SSC / HSC candidates:
// who they are, why they sit again, their board registration, the subjects they sit, the school's
// form fill-up fee (billed / paid) and where the board's form stands. Excel / PDF of the same list;
// the school's fee for each kind at the bottom. The admission office (student.write).
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle, FileSpreadsheet, FileText, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { candidateHref, parseCandidateParams } from "@/server/board/board-query";
import { boardSetup, candidateYears, listCandidates, STAGES } from "@/server/board/candidates";
import { BOARD_EXAMS, CANDIDATE_KINDS } from "@/server/services/board";
import { FeeRulesForm } from "./_components/fee-rules-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function BoardExamsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <BoardList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const stageTone: Record<string, string> = {
  APPLIED: "bg-muted text-foreground",
  FORM_FILLED: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-100",
  ADMIT_CARD: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-100",
  RESULT: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
};

async function BoardList({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("student.write");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("boardExams");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string } | null) => (x ? (bn ? x.nameBn : x.nameEn) : "");
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });

  const sp = await searchParams;
  const q = parseCandidateParams(sp);
  const [setup, years] = await Promise.all([boardSetup(sdb, q.exam), candidateYears(sdb, q.exam)]);
  const rows = await listCandidates(sdb, q.exam, { examYear: q.examYear, kind: q.kind, stage: q.stage, fee: q.fee, q: q.q });
  const due = rows.reduce((s, r) => s + Number(r.fee.due), 0);
  const exportQuery = candidateHref(q, {}, "").slice(1);
  const selectClass = "h-9 rounded-lg border border-input bg-transparent px-2 text-sm";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="max-w-[70ch] text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        {setup && (
          <Link href={`/admin/board-exams/new?exam=${q.exam}`} className={buttonVariants()} id="add-candidate">
            <Plus className="size-4" />{t("add")}
          </Link>
        )}
      </div>

      {sp.removed === "1" && <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">{t("removed")}</p>}

      <nav className="flex gap-1 border-b" aria-label={t("examTabs")}>
        {BOARD_EXAMS.map((e) => (
          <Link key={e} href={`/admin/board-exams?exam=${e}`} aria-current={q.exam === e ? "page" : undefined} data-exam-tab={e}
            className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-medium", q.exam === e ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t(`exams.${e}`)}
          </Link>
        ))}
      </nav>

      {!setup ? (
        <p className="rounded-md bg-muted p-4 text-sm" id="no-board-class">{t(`noClass.${q.exam}`)}</p>
      ) : (
        <>
          <form className="flex flex-wrap items-end gap-2" id="board-filter">
            <input type="hidden" name="exam" value={q.exam} />
            <label className="space-y-1 text-xs text-muted-foreground">
              <span className="block">{t("examYear")}</span>
              <select name="year" defaultValue={q.examYear ?? ""} className={selectClass}>
                <option value="">{t("allYears")}</option>
                {years.map((y) => <option key={y.year} value={y.year}>{y.year} ({format.number(y.count)})</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              <span className="block">{t("kind")}</span>
              <select name="kind" defaultValue={q.kind ?? ""} className={selectClass}>
                <option value="">{t("all")}</option>
                {CANDIDATE_KINDS.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              <span className="block">{t("stage")}</span>
              <select name="stage" defaultValue={q.stage ?? ""} className={selectClass}>
                <option value="">{t("all")}</option>
                {STAGES.map((s) => <option key={s} value={s}>{t(`stages.${s}`)}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              <span className="block">{t("fee")}</span>
              <select name="fee" defaultValue={q.fee ?? ""} className={selectClass}>
                <option value="">{t("all")}</option>
                <option value="due">{t("feeFilter.due")}</option>
                <option value="paid">{t("feeFilter.paid")}</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              <span className="block">{t("search")}</span>
              <input name="q" defaultValue={q.q} placeholder={t("searchHint")} className={cn(selectClass, "w-52")} />
            </label>
            <button type="submit" className={buttonVariants({ variant: "secondary" })}>{t("show")}</button>
            <span className="ml-auto flex gap-1">
              <a href={`/api/export/board-candidates?${exportQuery}`} className={buttonVariants({ variant: "outline", size: "sm" })} id="board-excel"><FileSpreadsheet className="size-4" />Excel</a>
              <a href={`/api/export/board-candidates?${exportQuery}&format=pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })} id="board-pdf"><FileText className="size-4" />PDF</a>
            </span>
          </form>

          <p className="text-sm text-muted-foreground" id="board-summary">
            {t("summary", { n: rows.length, due: taka(String(due)) })}
          </p>

          {rows.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground" id="board-empty">
              <p>{t("empty", { exam: t(`exams.${q.exam}`), cls: name(setup.cls) })}</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm" id="board-table">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("roll")}</th>
                    <th className="px-3 py-2 font-medium">{t("student")}</th>
                    <th className="px-3 py-2 font-medium">{t("kind")}</th>
                    <th className="px-3 py-2 font-medium">{t("regNo")}</th>
                    <th className="px-3 py-2 font-medium">{t("subjects")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("fee")}</th>
                    <th className="px-3 py-2 font-medium">{t("stage")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t align-top" data-candidate={r.enrollment.student.studentCode}>
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.enrollment.section.name}-{format.number(r.enrollment.roll, { useGrouping: false })}</td>
                      <td className="px-3 py-2">
                        <Link href={`/admin/board-exams/${r.id}`} className="font-medium underline-offset-4 hover:underline">{name(r.enrollment.student)}</Link>
                        <span className="block text-xs text-muted-foreground">{r.enrollment.student.studentCode}{r.enrollment.group ? ` · ${name(r.enrollment.group)}` : ""} · {r.examYear}</span>
                      </td>
                      <td className="px-3 py-2">
                        {t(`kinds.${r.kind}`)}
                        {r.prevYear && <span className="block text-xs text-muted-foreground">{t("lastSat", { year: r.prevYear })}</span>}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{r.regNo ?? <span className="text-muted-foreground">—</span>}{r.regSession && <span className="block text-muted-foreground">{r.regSession}</span>}</td>
                      <td className="px-3 py-2 text-xs">
                        {r.allSubjects ? t("allSubjects") : r.subjects.map((s) => s.subject.code).join(", ")}
                        {r.warnings.length > 0 && <span className="mt-0.5 flex items-center gap-1 text-amber-700 dark:text-amber-400" data-warnings={r.warnings.length}><AlertTriangle className="size-3.5" />{t("warningsN", { n: r.warnings.length })}</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {taka(r.fee.total)}
                        <span className="block text-xs">
                          {!r.fee.billed ? <span className="text-muted-foreground">{t("notBilled")}</span> : r.fee.due === "0.00" ? <span className="text-emerald-700 dark:text-emerald-400">{t("paid")}</span> : <span className="text-destructive">{t("dueAmount", { amount: taka(r.fee.due) })}</span>}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="outline" className={cn("border-transparent", stageTone[r.stage])} data-stage={r.stage}>{t(`stages.${r.stage}`)}</Badge>
                        {r.boardPassed !== null && <span className="block text-xs text-muted-foreground">{r.boardPassed ? t("passedGpa", { gpa: r.boardGpa ?? "" }) : t("failed")}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <details className="rounded-lg border p-4" id="fee-rules">
            <summary className="cursor-pointer text-sm font-medium">{t("feeRulesTitle", { exam: t(`exams.${q.exam}`) })}</summary>
            <p className="mt-2 text-sm text-muted-foreground">{t("feeRulesHint")}</p>
            <div className="mt-3">
              <FeeRulesForm exam={q.exam} rules={setup.rules} />
            </div>
          </details>
        </>
      )}
    </div>
  );
}
