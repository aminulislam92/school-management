// /portal/results — the chosen child's published results, newest year first (US-9.1 / 9.2,
// T5.15). Only those whose time has come (studentResults → isVisible).
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { cn } from "cn";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePortal } from "@/server/portal/children";
import { studentResults } from "@/server/results/student-results";
import { NoChild } from "../_components/no-child";

export default function PortalResultsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full" />}>
      <Results />
    </Suspense>
  );
}

async function Results() {
  const p = await requirePortal("exams");
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portalResults");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const years = await studentResults(p.sdb, p.child.studentId, new Date());
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      {years.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="results-none">{t("none")}</p>
      ) : (
        years.map((y) => (
          <Card key={y.id} data-session={y.name}>
            <CardHeader>
              <CardTitle className="text-base">{t("year", { session: y.name, cls: bn ? y.class.nameBn : y.class.nameEn, section: y.section, roll: y.roll })}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y">
                {[...y.results].reverse().map((r) => (
                  <li key={r.resultId}>
                    <Link href={`/portal/results/${r.resultId}`} className="flex items-center gap-3 py-3" data-result={r.resultId}>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{r.kind === "FINAL" ? t("final") : r.exam}</span>
                        <span className={cn("block text-sm", r.passed ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                          {r.passed ? t("passed") : t("failedIn", { n: r.failedSubjects })}
                          {r.merit ? <span className="text-muted-foreground"> · {t("merit", { n: r.merit })}</span> : null}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block text-lg font-semibold tabular-nums">{r.graded ? format.number(r.gpa, { minimumFractionDigits: 2 }) : "—"}</span>
                        <span className="block text-xs text-muted-foreground">{t("gpa")} · {r.letter}</span>
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
