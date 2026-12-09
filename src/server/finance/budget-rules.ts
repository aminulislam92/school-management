// The budget's rules (T21.5), no database: the fiscal year (July–June, named by the year it starts
// in), how much of a head's budget is used, and when to warn (90%) or say it is over (100%).
import { parseAmount } from "@/lib/money";
import { toPaisa } from "@/server/services/fees";

/** "2026-12-09" → 2026 (July 2026 – June 2027); "2027-03-01" → 2026. */
export function fiscalYearOf(ymd: string): number {
  const y = Number(ymd.slice(0, 4));
  return Number(ymd.slice(5, 7)) >= 7 ? y : y - 1;
}

/** The first and last day of a fiscal year. */
export const fiscalRange = (fy: number) => ({ first: `${fy}-07-01`, last: `${fy + 1}-06-30` });

export const WARN_AT = 0.9;
export type BudgetLevel = "none" | "ok" | "warn" | "over";

/** How much of the budget the actual is ("0.00" budget or none: no level). */
export function budgetUse(budget: string | null, actual: string): { share: number; level: BudgetLevel } {
  if (!budget || toPaisa(budget) <= 0) return { share: 0, level: "none" };
  const share = toPaisa(actual) / toPaisa(budget);
  return { share, level: share > 1 ? "over" : share >= WARN_AT ? "warn" : "ok" };
}

/** The bell's step for a share: 90 from 90%, 100 above the budget, else null. */
export const budgetStep = (share: number): 90 | 100 | null => (share > 1 ? 100 : share >= WARN_AT ? 90 : null);

/** The budget form: "b-<headId>" → amount; empty = no budget for that head. Bad amounts are named. */
export function parseBudgetForm(entries: [string, string][], headIds: ReadonlySet<number>): { ok: true; data: Map<number, string | null> } | { ok: false; errors: number[] } {
  const data = new Map<number, string | null>();
  const errors: number[] = [];
  for (const [k, raw] of entries) {
    const m = /^b-(\d+)$/.exec(k);
    if (!m || !headIds.has(Number(m[1]))) continue;
    const id = Number(m[1]);
    if (raw.trim() === "") { data.set(id, null); continue; }
    const a = parseAmount(raw);
    if (!a || Number(a) < 0) errors.push(id);
    else data.set(id, a);
  }
  return errors.length ? { ok: false, errors } : { ok: true, data };
}
