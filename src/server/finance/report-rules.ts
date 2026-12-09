// The finance reports' choices (T21.6), no database: which report, and the dates.
import { isYmd } from "@/lib/dates";

export const FINANCE_REPORTS = ["book", "heads", "rp", "grants", "donors"] as const;
export type FinanceReportKind = (typeof FINANCE_REPORTS)[number];
export const MAX_DAYS = 400; // a year and a bit: a book line per day of fees at most

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** The page's / export's query → the report (default: receipts & payments of this fiscal year so far). */
export function parseReportQuery(p: Params, today: string, fyStart: string) {
  const kind = (FINANCE_REPORTS as readonly string[]).includes(one(p.kind)) ? (one(p.kind) as FinanceReportKind) : "rp";
  let from = isYmd(one(p.from)) ? one(p.from) : fyStart;
  let to = isYmd(one(p.to)) ? one(p.to) : today;
  if (to > today) to = today;
  if (from > to) from = to;
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (days > MAX_DAYS) from = new Date(Date.parse(`${to}T00:00:00Z`) - MAX_DAYS * 86_400_000).toISOString().slice(0, 10);
  const account = Number(one(p.account));
  return { kind, from, to, account: Number.isInteger(account) && account > 0 ? account : null };
}
export type ReportQuery = ReturnType<typeof parseReportQuery>;

/** The previous day ("2026-07-01" → "2026-06-30"). */
export const dayBefore = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
