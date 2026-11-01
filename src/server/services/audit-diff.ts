// "What changed?" — for the audit log: only the fields whose value really changed,
// with the old and the new value. Pure, so it is easy to test.
//
//   changedFields({ roll: 5, name: "Rahim" }, { roll: 7, name: "Rahim" })
//   → { before: { roll: 5 }, after: { roll: 7 } }

export type Plain = string | number | boolean | null;
export type Snapshot = Record<string, Plain | Plain[]>;

/** Dates become "2026-03-15", numbers-as-text stay text, empty text and undefined become null. */
export function plain(v: unknown): Plain | Plain[] {
  if (v === undefined || v === null || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (Array.isArray(v)) return v.map((x) => plain(x) as Plain);
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  return String(v); // Decimal and friends
}

const same = (a: Plain | Plain[], b: Plain | Plain[]) => JSON.stringify(a) === JSON.stringify(b);

/** null when nothing changed. Keys only in `after` count as changed from null. */
export function changedFields(before: Record<string, unknown>, after: Record<string, unknown>): { before: Snapshot; after: Snapshot } | null {
  const b: Snapshot = {};
  const a: Snapshot = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const old = plain(before[key]);
    const now = plain(after[key]);
    if (same(old, now)) continue;
    b[key] = old;
    a[key] = now;
  }
  return Object.keys(a).length ? { before: b, after: a } : null;
}
