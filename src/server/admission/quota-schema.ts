// Quotas (T10.5). No database here: the forms and the pure choosing rule import it.
//   a circular turns quotas on one by one: a share of each class's seats (percent, rounded down)
//   or a number of seats per class; and "twins together" (a twin, or a brother or sister who
//   applied together and is linked by application number, is chosen with the other)
//   a parent claims one quota from their copy (the office can set or refuse it)
import { toEnglishDigits } from "@/lib/bangla";

export const QUOTA_KINDS = ["CATCHMENT", "FREEDOM_FIGHTER", "SIBLING", "STAFF_CHILD", "DISABLED"] as const;
export type QuotaKind = (typeof QUOTA_KINDS)[number];
export type QuotaRule = { kind: QuotaKind; mode: "PERCENT" | "SEATS"; value: number };
export type QuotaRules = { list: QuotaRule[]; twins: boolean };

export const NO_QUOTAS: QuotaRules = { list: [], twins: false };
export const quotasOn = (r: QuotaRules) => r.list.length > 0 || r.twins;

export function readQuotas(stored: unknown): QuotaRules {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return NO_QUOTAS;
  const o = stored as Record<string, unknown>;
  const list: QuotaRule[] = [];
  if (Array.isArray(o.list)) {
    for (const x of o.list) {
      if (!x || typeof x !== "object") continue;
      const r = x as Record<string, unknown>;
      if (!QUOTA_KINDS.includes(r.kind as QuotaKind) || list.some((l) => l.kind === r.kind)) continue;
      if ((r.mode !== "PERCENT" && r.mode !== "SEATS") || typeof r.value !== "number" || !Number.isInteger(r.value) || r.value <= 0) continue;
      list.push({ kind: r.kind as QuotaKind, mode: r.mode, value: r.value });
    }
  }
  list.sort((a, b) => QUOTA_KINDS.indexOf(a.kind) - QUOTA_KINDS.indexOf(b.kind));
  return { list, twins: o.twins === true };
}

/** A class's seats for each quota: percent rounded down, a number at most the seats; together never more than the seats. */
export function quotaSeats(seats: number, rules: QuotaRules): { kind: QuotaKind; seats: number }[] {
  let left = seats;
  return rules.list.map((r) => {
    const want = r.mode === "PERCENT" ? Math.floor((seats * r.value) / 100) : r.value;
    const n = Math.max(0, Math.min(want, left));
    left -= n;
    return { kind: r.kind, seats: n };
  });
}

/** The circular page's form: on_<KIND>, mode_<KIND>, value_<KIND>, twins. */
export function parseQuotaForm(f: FormData): { ok: true; data: QuotaRules } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const list: QuotaRule[] = [];
  let percent = 0;
  for (const kind of QUOTA_KINDS) {
    if (f.get(`on_${kind}`) !== "on") continue;
    const mode = f.get(`mode_${kind}`) === "SEATS" ? "SEATS" : "PERCENT";
    const raw = toEnglishDigits(String(f.get(`value_${kind}`) ?? "")).trim();
    const value = /^\d{1,4}$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isInteger(value) || value <= 0 || (mode === "PERCENT" && value > 100)) {
      errors[`value_${kind}`] = "value";
      continue;
    }
    if (mode === "PERCENT") percent += value;
    list.push({ kind, mode, value });
  }
  if (percent > 100) errors.form = "over100";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { list, twins: f.get("twins") === "on" } };
}

/** A typed application number ("২০২৭-০০১২" → "2027-0012"), or null. */
export function cleanAppNo(raw: string): string | null {
  const v = toEnglishDigits(raw).trim().toUpperCase();
  return /^[0-9A-Z-]{3,20}$/.test(v) ? v : null;
}
