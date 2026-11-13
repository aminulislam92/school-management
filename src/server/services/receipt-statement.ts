// A receipt's statement rows (US-6.6): an invoice's lines become rows, and a monthly fee's lines
// come together over months in a row — "মাসিক বেতন: জানু - অক্টো ২০২৬ (১০ × ৳৮০০)". Pure: no database.
import type { InvoiceLineType } from "@prisma/client";
import { amountText } from "@/lib/money";
import { fromPaisa, toPaisa } from "./fees";

/** One row of the statement: a month range of one fee ("monthly"), or a line as it is ("single"). */
export type StatementItem =
  | { kind: "monthly"; type: InvoiceLineType; feeType: { nameBn: string; nameEn: string }; title: string; from: YearMonth; to: YearMonth; count: number; each: string | null; amount: string }
  | { kind: "single"; type: InvoiceLineType; title: string; amount: string };
export type YearMonth = { year: number; month: number };

type StatementInvoice = {
  periodYear: number | null; periodMonth: number | null; feeTypeId: number; feeType: { nameBn: string; nameEn: string };
  lines: { type: InvoiceLineType; description: string; amount: { toFixed(n: number): string } | string }[];
};

/**
 * Lines → rows. A monthly invoice's line joins others of the same fee and kind (a discount: also the
 * same wording) when the months follow each other; a gap starts a new row. Other invoices' lines
 * (an exam fee) stay as they are. Rows keep the order they first appear in.
 */
export function statementItems(invoices: StatementInvoice[]): StatementItem[] {
  type Run = { key: string; type: InvoiceLineType; feeType: { nameBn: string; nameEn: string }; title: string; months: YearMonth[]; amounts: number[] };
  const out: (Run | StatementItem)[] = [];
  const open = new Map<string, Run>(); // the run each key is adding to
  for (const inv of invoices) {
    for (const l of inv.lines) {
      const paisa = toPaisa(amountText(l.amount));
      if (inv.periodYear == null || inv.periodMonth == null) {
        out.push({ kind: "single", type: l.type, title: l.description, amount: fromPaisa(paisa) });
        continue;
      }
      const ym = { year: inv.periodYear, month: inv.periodMonth };
      const key = `${inv.feeTypeId}|${l.type}|${l.type === "DISCOUNT" ? l.description : ""}`;
      const run = open.get(key);
      const last = run?.months.at(-1);
      if (run && last && last.year * 12 + last.month + 1 === ym.year * 12 + ym.month) {
        run.months.push(ym);
        run.amounts.push(paisa);
      } else {
        const fresh: Run = { key, type: l.type, feeType: inv.feeType, title: l.type === "DISCOUNT" ? l.description : "", months: [ym], amounts: [paisa] };
        open.set(key, fresh);
        out.push(fresh);
      }
    }
  }
  return out.map((r) => {
    if (!("key" in r)) return r;
    const same = r.amounts.every((a) => a === r.amounts[0]);
    const sum = r.amounts.reduce((t, a) => t + a, 0);
    return {
      kind: "monthly", type: r.type, feeType: r.feeType, title: r.title, from: r.months[0], to: r.months.at(-1)!, count: r.months.length,
      each: same && r.months.length > 1 ? fromPaisa(r.amounts[0]) : null, amount: fromPaisa(sum),
    };
  });
}
