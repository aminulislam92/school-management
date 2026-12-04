// The library's reports (T16.7), no database: which report, and its filters, from the page's
// link (the same link builds the Excel / PDF file). Anything unknown falls back to the default.
import { isYmd } from "@/lib/dates";

export const LIBRARY_REPORTS = ["out", "late", "popular", "lost", "cards", "lostCards", "dues"] as const;
export type LibraryReportKind = (typeof LIBRARY_REPORTS)[number];
/** Members' cards: everyone, with a working card, without one, or with an expired one. */
export const CARD_FILTERS = ["all", "has", "none", "expired"] as const;
export type CardFilter = (typeof CARD_FILTERS)[number];
/** Whose cards: all students, a class, a section, or the staff. */
export type ReportScope = { all: true } | { classId: number } | { sectionId: number } | { staff: true };

export type LibraryReportQuery = {
  kind: LibraryReportKind;
  scope: ReportScope; // the cards report
  cards: CardFilter; // the cards report
  from: string; // the most-read report: lent from … to …
  to: string;
};

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const posInt = (s: string) => (/^\d{1,9}$/.test(s) && Number(s) > 0 ? Number(s) : null);

/** "section:12" | "class:3" | "staff" | "all" → the scope; anything else: all students. */
export function parseScope(raw: string): ReportScope {
  if (raw === "staff") return { staff: true };
  const [k, v] = raw.split(":");
  const n = posInt(v ?? "");
  if (n && k === "section") return { sectionId: n };
  if (n && k === "class") return { classId: n };
  return { all: true };
}
export const scopeParam = (s: ReportScope) => ("staff" in s ? "staff" : "sectionId" in s ? `section:${s.sectionId}` : "classId" in s ? `class:${s.classId}` : "all");

/** The page's / file's query → the report. Most read: this year by default, from ≤ to. */
export function parseLibraryReport(params: Params, today: string): LibraryReportQuery {
  const kind = (LIBRARY_REPORTS as readonly string[]).includes(one(params.kind)) ? (one(params.kind) as LibraryReportKind) : "out";
  const cards = (CARD_FILTERS as readonly string[]).includes(one(params.cards)) ? (one(params.cards) as CardFilter) : "all";
  let from = isYmd(one(params.from)) ? one(params.from) : `${today.slice(0, 4)}-01-01`;
  let to = isYmd(one(params.to)) ? one(params.to) : today;
  if (from > to) [from, to] = [to, from];
  return { kind, scope: parseScope(one(params.scope)), cards, from, to };
}

/** The link back to a report (page or file). */
export function libraryReportQuery(q: LibraryReportQuery): string {
  const p = new URLSearchParams({ kind: q.kind });
  if (q.kind === "cards") {
    p.set("scope", scopeParam(q.scope));
    p.set("cards", q.cards);
  }
  if (q.kind === "popular") {
    p.set("from", q.from);
    p.set("to", q.to);
  }
  return p.toString();
}

/** Does a member's newest card pass the cards filter? `state`: the card today, or null for none. */
export function cardPasses(filter: CardFilter, state: string | null): boolean {
  if (filter === "all") return true;
  if (filter === "has") return state === "ACTIVE";
  if (filter === "expired") return state === "EXPIRED";
  return state !== "ACTIVE" && state !== "EXPIRED"; // none: never had one, or it was lost / cancelled / replaced
}
