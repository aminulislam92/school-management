// /portal/results/55 — one result: subject marks and grades, and the marksheet PDF (T5.15).
// Only a result of one of the user's own children, once visible; anything else is 404.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FileDown } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePortal } from "@/server/portal/children";
import { visibleResultOwner } from "@/server/portal/results";
import { studentResults } from "@/server/results/student-results";

type Params = Promise<{ id: string }>;

export default function PortalResultPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Result params={params} />
    </Suspense>
  );
}

async function Result({ params }: { params: Params }) {
  const p = await requirePortal("exams");
  await connection();
  const now = new Date();
  const id = Number((await params).id);
  const owner = await visibleResultOwner(p.sdb, p.children.map((c) => c.studentId), id, now);
  if (!owner) notFound();
  const years = await studentResults(p.sdb, owner, now);
  const year = years.find((y) => y.results.some((r) => r.resultId === id));
  const r = year?.results.find((x) => x.resultId === id);
  if (!year || !r) notFound();
  const kid = p.children.find((c) => c.studentId === owner)!;
  const t = await getTranslations("portalResults");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const num = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  return (
    <div className="space-y-4" id="portal-result">
      <Link href="/portal/results" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-xl font-semibold">{r.kind === "FINAL" ? t("final") : r.exam}</h1>
        <p className="text-sm text-muted-foreground">{name(kid)} · {t("year", { session: year.name, cls: bn ? year.class.nameBn : year.class.nameEn, section: year.section, roll: year.roll })}</p>
      </div>
      <div className="grid grid-cols-3 gap-3" id="result-tiles">
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">{t("gpa")}</div>
          <div className="text-xl font-semibold tabular-nums">{r.graded ? format.number(r.gpa, { minimumFractionDigits: 2 }) : "—"}</div>
          <div className="text-xs">{r.letter}</div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">{t("result")}</div>
          <div className={cn("text-lg font-semibold", r.passed ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>{r.passed ? t("passed") : t("failed")}</div>
          {!r.passed && <div className="text-xs text-muted-foreground">{t("failedIn", { n: r.failedSubjects })}</div>}
        </div>
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">{t("meritTitle")}</div>
          <div className="text-xl font-semibold tabular-nums">{r.merit ? format.number(r.merit) : "—"}</div>
          {r.sectionMerit ? <div className="text-xs text-muted-foreground">{t("inSection", { n: r.sectionMerit })}</div> : null}
        </div>
      </div>
      {r.remark && (
        <div className="rounded-lg border p-3 text-sm whitespace-pre-line" id="result-remark">
          <div className="text-xs text-muted-foreground">{t("remark")}</div>
          {r.remark}
        </div>
      )}
      <Card>
        <CardContent className="overflow-x-auto pt-6">
          <table className="w-full text-sm" id="result-subjects">
            <thead className="text-xs text-muted-foreground">
              <tr className="text-left">
                <th className="py-1 font-medium">{t("subject")}</th>
                <th className="py-1 text-right font-medium">{t("marks")}</th>
                <th className="py-1 pl-3 text-right font-medium">{t("grade")}</th>
              </tr>
            </thead>
            <tbody>
              {r.subjects.map((s) => (
                <tr key={s.key} className={cn("border-t", s.failed && !s.extra && "text-destructive")}>
                  <td className="py-2">
                    {name(s)}
                    {s.fourth && <span className="ml-1 text-xs text-muted-foreground">({t("fourth")})</span>}
                    {s.extra && <span className="ml-1 text-xs text-muted-foreground">({t("notCounted")})</span>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{s.absent ? t("absent") : s.missing ? "—" : `${num(s.obtained)} / ${num(s.full)}`}</td>
                  <td className="py-2 pl-3 text-right font-medium">{s.letter}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted-foreground">{t("total", { total: num(r.total), full: num(r.fullMarks) })}</p>
        </CardContent>
      </Card>
      <a href={`/portal/results/${r.resultId}/pdf`} target="_blank" rel="noopener" className={buttonVariants({ className: "w-full" })} id="marksheet-pdf">
        <FileDown className="size-4" />{t("pdf")}
      </a>
    </div>
  );
}
