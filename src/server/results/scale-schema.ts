// Rules for a school's grade scales (US-7.3). No database access, so the browser form can import it.
//
//   a scale   a name, a level (or none = for every level), "default for its level", and bands.
//             No bands = comment-only (e.g. Play–KG): results show marks but no grade or GPA.
//   bands     2–12, each a letter (1–3 characters), the lowest percent it starts at and its
//             point (0–5). The form asks only for the starting percent: each band ends just
//             below the next one up (79.99 under 80), the top one at 100, so there is never a
//             gap or an overlap. The top band starts above 0, the bottom one at 0 and is the fail
//             band (F); points don't rise as the percent falls; no letter twice.
//   which     a class without its own result config uses: the default scale of its level, else
//             any scale of its level, else the default for every level, else any (pickScale).
import type { Level } from "@prisma/client";
import { toEnglishDigits } from "@/lib/bangla";

export const SCALE_LEVELS = ["PRE_PRIMARY", "PRIMARY", "SECONDARY", "HIGHER_SECONDARY"] as const satisfies readonly Level[];
export const MAX_BANDS = 12;

export type BandInput = { letter: string; minPercent: number; maxPercent: number; point: number; isFail: boolean };
export type ScaleInput = { name: string; level: Level | null; isDefault: boolean; commentOnly: boolean; bands: BandInput[] };

const h = (n: number) => Math.round(n * 100);
const DECIMAL = /^\d{1,3}(\.\d{1,2})?$/;

/**
 * Fields: name, level ("" = every level), isDefault ("on"), commentOnly ("on"), and per row i:
 * letter:i, min:i, point:i (a row with all three empty is skipped). Rows can come in any order.
 */
export function parseScaleForm(f: Record<string, string>): { ok: true; data: ScaleInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = (f.name ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) errors.name = "name";
  const level = (f.level ?? "") === "" ? null : (f.level as Level);
  if (level !== null && !(SCALE_LEVELS as readonly string[]).includes(level)) errors.level = "level";
  const isDefault = f.isDefault === "on";
  const commentOnly = f.commentOnly === "on";

  const rows: { i: number; letter: string; min: number; point: number }[] = [];
  if (!commentOnly) {
    const ids = [...new Set(Object.keys(f).map((k) => /^(?:letter|min|point):(\d+)$/.exec(k)?.[1]).filter((x): x is string => !!x))];
    for (const i of ids) {
      const letter = (f[`letter:${i}`] ?? "").trim();
      const min = toEnglishDigits(f[`min:${i}`] ?? "").trim();
      const point = toEnglishDigits(f[`point:${i}`] ?? "").trim();
      if (!letter && !min && !point) continue;
      if (!letter || letter.length > 3) errors[`letter:${i}`] = "letter";
      if (!DECIMAL.test(min) || Number(min) > 100) errors[`min:${i}`] = "percent";
      if (!DECIMAL.test(point) || Number(point) > 5) errors[`point:${i}`] = "point";
      rows.push({ i: Number(i), letter, min: Number(min), point: Number(point) });
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  if (commentOnly) return { ok: true, data: { name, level, isDefault, commentOnly, bands: [] } };

  if (rows.length < 2) return { ok: false, errors: { bands: "tooFew" } };
  if (rows.length > MAX_BANDS) return { ok: false, errors: { bands: "tooMany" } };
  rows.sort((a, b) => b.min - a.min);
  const letters = new Set<string>();
  for (const [n, r] of rows.entries()) {
    if (letters.has(r.letter.toUpperCase())) errors[`letter:${r.i}`] = "letterTwice";
    letters.add(r.letter.toUpperCase());
    const up = rows[n - 1];
    if (up && h(up.min) === h(r.min)) errors[`min:${r.i}`] = "percentTwice";
    if (up && r.point > up.point) errors[`point:${r.i}`] = "pointOrder";
  }
  const bottom = rows[rows.length - 1];
  if (h(bottom.min) !== 0) errors[`min:${bottom.i}`] = "bottomZero";
  if (Object.keys(errors).length) return { ok: false, errors };

  const bands = rows.map((r, n) => ({
    letter: r.letter,
    minPercent: r.min,
    maxPercent: n === 0 ? 100 : (h(rows[n - 1].min) - 1) / 100, // just below the band above
    point: r.point,
    isFail: n === rows.length - 1,
  }));
  return { ok: true, data: { name, level, isDefault, commentOnly, bands } };
}

/** A scale's bands as one readable line, for the audit log: "A+ 80–100 5.00; …; F 0–32.99 0.00". */
export function describeBands(bands: readonly { letter: string; minPercent: number; maxPercent: number; point: number }[]): string {
  if (bands.length === 0) return "comment-only";
  return [...bands].sort((a, b) => b.minPercent - a.minPercent).map((b) => `${b.letter} ${b.minPercent}–${b.maxPercent} ${b.point.toFixed(2)}`).join("; ");
}

/** The scale a class uses when it has no result config of its own (see the top of this file). */
export function pickScale<T extends { id: number; level: Level | null; isDefault: boolean }>(scales: readonly T[], level: Level | null): T | null {
  const byId = [...scales].sort((a, b) => a.id - b.id);
  const own = byId.filter((s) => level !== null && s.level === level);
  const all = byId.filter((s) => s.level === null);
  return own.find((s) => s.isDefault) ?? own[0] ?? all.find((s) => s.isDefault) ?? all[0] ?? byId[0] ?? null;
}
