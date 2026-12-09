// /admin/finance/budget?fy=2026 — the year's budget (T21.5), July–June: per head the budget, what
// actually happened (approved expenses, other income), what is left, warnings at 90% and over;
// fees as they came. Setting it and copying last year's: finance.setup. Seeing it: report.finance.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Copy, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { budgetYear } from "@/server/finance/budget";
import { copyBudgetAction } from "@/server/finance/budget-actions";
import { fiscalYearOf } from "@/server/finance/budget-rules";
import { ensureHeads } from "@/server/finance/heads";
import { headName } from "@/server/finance/heads-schema";
import { BudgetTable } from "./budget-table";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function FinanceBudgetPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("financeBudget");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Budget searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Budget({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("report.finance");
  await connection(); // this fiscal year
  const t = await getTranslations("financeBudget");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const current = fiscalYearOf(toDhakaYmd(new Date()));
  const asked = Number((await searchParams).fy);
  const fy = Number.isInteger(asked) && asked >= 2000 && asked <= current + 1 ? asked : current;
  const { school, sdb } = await getSchoolDb();
  await ensureHeads(sdb, school.id);
  const year = await budgetYear(sdb, fy);
  const setup = can(user.roles, "finance.setup");
  const fyName = (y: number) => t("fy", { from: format.number(y, { useGrouping: false }), to: format.number(y + 1, { useGrouping: false }) });
  const warn = year.rows.filter((r) => r.kind === "EXPENSE" && (r.level === "warn" || r.level === "over"));
  const noBudget = year.rows.every((r) => r.budget === null);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/admin/finance/budget?fy=${fy - 1}`} className={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label={t("prev")}><ChevronLeft className="size-4" /></Link>
        <span className="font-semibold" id="budget-fy">{fyName(fy)}</span>
        {fy <= current && <Link href={`/admin/finance/budget?fy=${fy + 1}`} className={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label={t("next")}><ChevronRight className="size-4" /></Link>}
        <span className="ms-auto text-sm text-muted-foreground">{t("fees", { amount: `৳${format.number(Number(year.fees), { maximumFractionDigits: 2 })}` })}</span>
      </div>
      {warn.length > 0 && (
        <p role="status" id="budget-warn" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />{t("warn", { heads: warn.map((r) => `${headName(r, bn)} (${format.number(Math.round(r.share * 100))}%)`).join(", ") })}
        </p>
      )}
      {setup && noBudget && (
        <form action={copyBudgetAction} className="flex items-center gap-2 text-sm">
          <input type="hidden" name="fy" value={fy} />
          <span className="text-muted-foreground">{t("emptyYear")}</span>
          <Button type="submit" size="sm" variant="outline"><Copy className="size-4" />{t("copy", { from: fyName(fy - 1) })}</Button>
        </form>
      )}
      <BudgetTable
        fy={fy}
        editable={setup}
        totals={year.totals}
        rows={year.rows.map((r) => ({ id: r.id, kind: r.kind, name: headName(r, bn), isActive: r.isActive, budget: r.budget, actual: r.actual, left: r.left, share: r.share, level: r.level }))}
      />
    </div>
  );
}
