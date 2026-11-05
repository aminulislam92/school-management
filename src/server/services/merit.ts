// Business rule: the merit list (US-7.5): higher GPA first, then more total marks, then the
// smaller roll. Every student gets their own place (the roll settles any tie), in the class and
// in their section. A student without a GPA (comment-only class) gets no place.
export type MeritRow = { id: number; gpa: number | null; total: number; roll: number; sectionId: number };

export function meritPlaces(rows: readonly MeritRow[]): Map<number, { class: number | null; section: number | null }> {
  const ranked = rows.filter((r) => r.gpa !== null).sort((a, b) => b.gpa! - a.gpa! || b.total - a.total || a.roll - b.roll || a.sectionId - b.sectionId);
  const out = new Map<number, { class: number | null; section: number | null }>(rows.map((r) => [r.id, { class: null, section: null }]));
  const inSection = new Map<number, number>();
  ranked.forEach((r, i) => {
    const s = (inSection.get(r.sectionId) ?? 0) + 1;
    inSection.set(r.sectionId, s);
    out.set(r.id, { class: i + 1, section: s });
  });
  return out;
}
