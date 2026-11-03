// Reading the fee report address (/admin/fees/reports?view=dues&classId=9 ...): pure, so the
// page and the Excel export read it the same way. Bad values fall back to safe defaults.
import { addDays, isYmd } from "@/lib/dates";

export const REPORT_VIEWS = ["collection", "dues", "late"] as const;
export type ReportView = (typeof REPORT_VIEWS)[number];
export const MAX_RANGE_DAYS = 366;

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const posInt = (v: string) => (/^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : undefined);

export type FeeReportQuery = { view: ReportView; from: string; to: string; sessionId?: number; classId?: number; sectionId?: number };

/** Default: today's collection. Dates: never after today; `from` ≤ `to`; at most a year. */
export function parseFeeReportQuery(params: Params, today: string): FeeReportQuery {
  const view = (REPORT_VIEWS as readonly string[]).includes(one(params.view)) ? (one(params.view) as ReportView) : "collection";
  let to = isYmd(one(params.to)) && one(params.to) <= today ? one(params.to) : today;
  let from = isYmd(one(params.from)) && one(params.from) <= today ? one(params.from) : to;
  if (from > to) [from, to] = [to, from];
  if (from < addDays(to, -(MAX_RANGE_DAYS - 1))) from = addDays(to, -(MAX_RANGE_DAYS - 1));
  return { view, from, to, sessionId: posInt(one(params.sessionId)), classId: posInt(one(params.classId)), sectionId: posInt(one(params.sectionId)) };
}

export function feeReportHref(q: FeeReportQuery, change: Partial<FeeReportQuery> = {}, base = "/admin/fees/reports") {
  const n = { ...q, ...change };
  const sp = new URLSearchParams({ view: n.view });
  if (n.view !== "dues") {
    sp.set("from", n.from);
    sp.set("to", n.to);
  } else {
    if (n.sessionId) sp.set("sessionId", String(n.sessionId));
    if (n.classId) sp.set("classId", String(n.classId));
    if (n.sectionId) sp.set("sectionId", String(n.sectionId));
  }
  return `${base}?${sp}`;
}
