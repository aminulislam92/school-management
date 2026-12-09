"use client";

// The year's budget (T21.5): per kind a row per head — budget (a box for those who set it), actual,
// left, a bar (amber from 90%, red over). One "save" for the whole year.
import { useActionState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { saveBudgetAction, type BudgetFormState } from "@/server/finance/budget-actions";
import type { BudgetLevel } from "@/server/finance/budget-rules";

export type BudgetRow = { id: number; kind: "INCOME" | "EXPENSE"; name: string; isActive: boolean; budget: string | null; actual: string; left: string | null; share: number; level: BudgetLevel };
export type BudgetTotals = { incomeBudget: string; incomeActual: string; expenseBudget: string; expenseActual: string };

const BAR: Record<BudgetLevel, string> = { none: "bg-muted-foreground/30", ok: "bg-emerald-600", warn: "bg-amber-500", over: "bg-destructive" };

export function BudgetTable({ fy, rows, totals, editable }: { fy: number; rows: BudgetRow[]; totals: BudgetTotals; editable: boolean }) {
  const t = useTranslations("financeBudget");
  const format = useFormatter();
  const [state, action, pending] = useActionState(saveBudgetAction, { at: 0 } as BudgetFormState);
  const money = (m: string | null) => (m === null ? "—" : `${Number(m) < 0 ? "−" : ""}৳${format.number(Math.abs(Number(m)), { maximumFractionDigits: 2 })}`);
  const bad = new Set(state.errors ?? []);
  const section = (kind: "INCOME" | "EXPENSE") => {
    const list = rows.filter((r) => r.kind === kind);
    const tb = kind === "INCOME" ? totals.incomeBudget : totals.expenseBudget;
    const ta = kind === "INCOME" ? totals.incomeActual : totals.expenseActual;
    return (
      <div className="space-y-2" key={kind}>
        <h2 className="text-lg font-semibold">{t(`kinds.${kind}`)}</h2>
        <div className="overflow-x-auto rounded-md border">
          <Table id={`budget-${kind.toLowerCase()}`}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("head")}</TableHead>
                <TableHead className="w-40 text-right">{t("budget")}</TableHead>
                <TableHead className="text-right">{t(`actual.${kind}`)}</TableHead>
                <TableHead className="text-right">{t(`left.${kind}`)}</TableHead>
                <TableHead className="w-40" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((r) => (
                <TableRow key={r.id} data-head={r.id} data-level={r.level} className={r.isActive ? undefined : "text-muted-foreground"}>
                  <TableCell className="text-sm">{r.name}</TableCell>
                  <TableCell className="text-right">
                    {editable ? (
                      <Input name={`b-${r.id}`} form="budget-form" inputMode="decimal" defaultValue={state.values?.[`b-${r.id}`] ?? (r.budget ? String(Number(r.budget)) : "")} aria-invalid={bad.has(r.id)} aria-label={t("budgetFor", { head: r.name })} className="h-8 text-right" />
                    ) : (
                      <span className="tabular-nums">{money(r.budget)}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{money(r.actual)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", r.left !== null && Number(r.left) < 0 && kind === "EXPENSE" && "text-destructive")}>{money(r.left)}</TableCell>
                  <TableCell>
                    {r.level !== "none" && (
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(r.share * 100))}>
                          <div className={cn("h-full rounded-full", kind === "INCOME" ? "bg-sky-600" : BAR[r.level])} style={{ width: `${Math.min(100, Math.round(r.share * 100))}%` }} />
                        </div>
                        <span className={cn("w-10 text-right text-xs tabular-nums", kind === "EXPENSE" && r.level === "over" && "font-semibold text-destructive", kind === "EXPENSE" && r.level === "warn" && "text-amber-700 dark:text-amber-400")}>{format.number(Math.round(r.share * 100))}%</span>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="font-semibold">
                <TableCell>{t("total")}</TableCell>
                <TableCell className="text-right tabular-nums">{money(tb)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(ta)}</TableCell>
                <TableCell />
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    );
  };
  return (
    <div className="space-y-6">
      {section("EXPENSE")}
      {section("INCOME")}
      {editable && (
        <form id="budget-form" action={action} key={state.at} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="fy" value={fy} />
          <Button type="submit" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
          {state.saved !== undefined && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved", { n: state.saved })}</span>}
          {bad.size > 0 && <span role="alert" className="text-sm text-destructive">{t("bad")}</span>}
          <span className="text-xs text-muted-foreground">{t("emptyHint")}</span>
        </form>
      )}
    </div>
  );
}
