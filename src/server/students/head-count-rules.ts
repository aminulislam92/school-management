// The school's head count, without the database (easy to test):
// students by class (and group, for classes that have groups) split into ছাত্র / ছাত্রী / অন্যান্য,
// and teachers / staff split by gender (a staff member's gender may be blank).

export type GenderCount = { male: number; female: number; other: number; total: number };
export type GenderKey = "MALE" | "FEMALE" | "OTHER";

const empty = (): GenderCount => ({ male: 0, female: 0, other: 0, total: 0 });
const add = (c: GenderCount, gender: GenderKey, n: number) => {
  if (gender === "MALE") c.male += n;
  else if (gender === "FEMALE") c.female += n;
  else c.other += n;
  c.total += n;
};

export type ClassRow = GenderCount & {
  classId: number;
  /** Only the groups this class really has students in (বিজ্ঞান, মানবিক …); empty for a class without groups. */
  groups: (GenderCount & { groupId: number | null })[];
};

/**
 * One row per class, in the school's class order, from counts per (class, group, gender).
 * A class where only some students have a group shows the rest as a "no group" line (groupId null),
 * so the group lines always add up to the class.
 */
export function classRows(
  counts: { classId: number; groupId: number | null; gender: GenderKey; n: number }[],
  classOrder: number[],
): { rows: ClassRow[]; total: GenderCount } {
  const byClass = new Map<number, ClassRow>();
  const total = empty();
  for (const c of counts) {
    if (c.n <= 0) continue;
    let row = byClass.get(c.classId);
    if (!row) byClass.set(c.classId, (row = { classId: c.classId, ...empty(), groups: [] }));
    add(row, c.gender, c.n);
    add(total, c.gender, c.n);
    let g = row.groups.find((x) => x.groupId === c.groupId);
    if (!g) row.groups.push((g = { groupId: c.groupId, ...empty() }));
    add(g, c.gender, c.n);
  }
  const rank = new Map(classOrder.map((id, i) => [id, i]));
  const rows = [...byClass.values()].sort((a, b) => (rank.get(a.classId) ?? 1e9) - (rank.get(b.classId) ?? 1e9) || a.classId - b.classId);
  for (const r of rows) {
    // no group at all → no group lines; otherwise groups first, "no group" last
    if (r.groups.every((g) => g.groupId === null)) r.groups = [];
    else r.groups.sort((a, b) => (a.groupId === null ? 1 : b.groupId === null ? -1 : a.groupId - b.groupId));
  }
  return { rows, total };
}

export type StaffCount = { male: number; female: number; blank: number; total: number };

/** Teachers and staff, each split by gender; "blank" = gender not written yet (or অন্যান্য). */
export function staffCounts(counts: { category: "TEACHER" | "STAFF"; gender: GenderKey | null; n: number }[]) {
  const out = { teachers: { male: 0, female: 0, blank: 0, total: 0 } as StaffCount, staff: { male: 0, female: 0, blank: 0, total: 0 } as StaffCount };
  for (const c of counts) {
    const box = c.category === "TEACHER" ? out.teachers : out.staff;
    if (c.gender === "MALE") box.male += c.n;
    else if (c.gender === "FEMALE") box.female += c.n;
    else box.blank += c.n;
    box.total += c.n;
  }
  return out;
}

/** A whole-number share, 0 when there is nothing to share (no "NaN%"). */
export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
