// The audit log's filters from the address (US-10.2, T5.19):
//   /admin/audit-logs?entity=Payment&action=VOID&user=12&from=2026-11-01&to=2026-11-30&q=345&page=2
// Pure: never throws, anything odd is ignored. Also turns one log line's before/after into
// rows a person can read ("roll: 5 → 7").
import { toEnglishDigits } from "@/lib/bangla";
import { dhakaDayEnd, dhakaDayStart, isYmd } from "@/lib/dates";

export const AUDIT_PAGE_SIZE = 50;
/** Most lines one Excel / PDF file holds; narrow the filters for more. */
export const AUDIT_EXPORT_MAX = 5000;

export type AuditQuery = {
  entity: string | null; // "Student", "Payment" … (what the code writes)
  action: string | null; // "UPDATE", "VOID" …
  user: number | null;
  from: string | null; // Dhaka days, inclusive
  to: string | null;
  q: string | null; // the changed row's id ("2174", "ABSENT")
  page: number;
};

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
// Names the code writes are plain words: "Student", "SMS_CREDITS_ADJUST".
const WORD = /^[A-Za-z][A-Za-z_]{0,39}$/;

export function parseAuditParams(p: Params): AuditQuery {
  const entity = one(p.entity).trim();
  const action = one(p.action).trim();
  const user = Number(toEnglishDigits(one(p.user)));
  let from = toEnglishDigits(one(p.from)).trim();
  let to = toEnglishDigits(one(p.to)).trim();
  if (!isYmd(from)) from = "";
  if (!isYmd(to)) to = "";
  if (from && to && from > to) [from, to] = [to, from]; // typed the wrong way round
  const q = toEnglishDigits(one(p.q)).trim().slice(0, 40);
  const page = Number(toEnglishDigits(one(p.page)));
  return {
    entity: WORD.test(entity) ? entity : null,
    action: WORD.test(action) ? action : null,
    user: Number.isInteger(user) && user > 0 ? user : null,
    from: from || null,
    to: to || null,
    q: q || null,
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

/** The address for these filters (page 1 unless a page is given). `base` lets the export reuse it. */
export function auditHref(q: AuditQuery, change: Partial<AuditQuery> = {}, base = "/admin/audit-logs") {
  const x = { ...q, page: 1, ...change };
  const sp = new URLSearchParams();
  if (x.entity) sp.set("entity", x.entity);
  if (x.action) sp.set("action", x.action);
  if (x.user) sp.set("user", String(x.user));
  if (x.from) sp.set("from", x.from);
  if (x.to) sp.set("to", x.to);
  if (x.q) sp.set("q", x.q);
  if (x.page > 1) sp.set("page", String(x.page));
  const s = sp.toString();
  return `${base}${s ? `?${s}` : ""}`;
}

/** The filter part of the Prisma `where` (the school is added by `sdb`). */
export function auditWhere(q: AuditQuery) {
  return {
    ...(q.entity ? { entity: q.entity } : {}),
    ...(q.action ? { action: q.action } : {}),
    ...(q.user ? { userId: q.user } : {}),
    ...(q.q ? { entityId: q.q } : {}),
    ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: dhakaDayStart(q.from) } : {}), ...(q.to ? { lte: dhakaDayEnd(q.to) } : {}) } } : {}),
  };
}

// ── Before → after, for people ─────────────────────────────────────────

export type ChangeRow = { field: string; before: string | null; after: string | null };
const MAX_TEXT = 200;

/** One value as short text: null stays null, lists are joined, objects become JSON. */
export function showValue(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  let s: string;
  if (Array.isArray(v)) s = v.map((x) => showValue(x) ?? "—").join(", ");
  else if (typeof v === "object") s = JSON.stringify(v);
  else s = String(v);
  return s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT - 1)}…` : s;
}

const asRecord = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/**
 * The fields of one log line, in the order they were written: what it was, what it became.
 * A line with only `after` (a CREATE) has every `before` null, and the reverse for a DELETE.
 * Something that isn't an object (old data, a plain value) is shown under the field "—".
 */
export function changeRows(before: unknown, after: unknown): ChangeRow[] {
  const b = asRecord(before);
  const a = asRecord(after);
  const rows: ChangeRow[] = [];
  for (const field of new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])) {
    rows.push({ field, before: showValue(b?.[field]), after: showValue(a?.[field]) });
  }
  if (!b && before !== null && before !== undefined) rows.unshift({ field: "—", before: showValue(before), after: a ? null : showValue(after) });
  else if (!a && after !== null && after !== undefined) rows.push({ field: "—", before: null, after: showValue(after) });
  return rows;
}

/** The same as one line of text, for Excel: "roll: 5 → 7; section: A → B". */
export function changeText(before: unknown, after: unknown): string {
  return changeRows(before, after)
    .map((r) => (r.before === null ? `${r.field}: ${r.after ?? "—"}` : `${r.field}: ${r.before} → ${r.after ?? "—"}`))
    .join("; ");
}
