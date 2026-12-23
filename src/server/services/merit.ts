// Business rule: the merit list (US-7.5). Every student gets their own place (the roll settles
// any tie), in the class and in their section, numbered on from the passed to the failed:
//   passed  higher GPA first, then more total marks, then the smaller roll
//   failed  after everyone who passed: fewer failed subjects first, then more total marks, then roll
// A student without a GPA (comment-only class) gets no place.
export type MeritRow = { id: number; gpa: number | null; total: number; roll: number; sectionId: number; passed: boolean; failed: number };

export function meritPlaces(rows: readonly MeritRow[]): Map<number, { class: number | null; section: number | null }> {
  const ranked = rows
    .filter((r) => r.gpa !== null)
    .sort((a, b) => Number(b.passed) - Number(a.passed) || b.gpa! - a.gpa! || (a.passed ? 0 : a.failed - b.failed) || b.total - a.total || a.roll - b.roll || a.sectionId - b.sectionId);
  const out = new Map<number, { class: number | null; section: number | null }>(rows.map((r) => [r.id, { class: null, section: null }]));
  const inSection = new Map<number, number>();
  ranked.forEach((r, i) => {
    const s = (inSection.get(r.sectionId) ?? 0) + 1;
    inSection.set(r.sectionId, s);
    out.set(r.id, { class: i + 1, section: s });
  });
  return out;
}

/**
 * The highest marks in each subject of a class (for the marksheet): among the regular students
 * (an irregular board candidate sits some subjects only), not counting absent or missing ones.
 * A subject nobody sat gets no entry.
 */
export function highestMarks(rows: readonly { irregular: boolean; subjects: readonly { key: string; obtained: number; absent: boolean; missing: boolean }[] }[]): Map<string, number> {
  const best = new Map<string, number>();
  for (const r of rows) {
    if (r.irregular) continue;
    for (const s of r.subjects) {
      if (s.absent || s.missing) continue;
      if (!best.has(s.key) || s.obtained > best.get(s.key)!) best.set(s.key, s.obtained);
    }
  }
  return best;
}
