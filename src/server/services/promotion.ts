// Business rule: year-end promotion (US-3.6). Pure functions: no database, so every rule has
// a unit test.
//   what happens   passed (or no published result: everyone counts as passed) → PROMOTE to the
//                  next class; failed → DETAIN (same class, next session); after the last class
//                  of a stage (10 without 11 in the same kind of session, 12) → GRADUATE.
//                  Class 10 with an 11 (school + college): GRADUATE by default, PROMOTE by hand.
//   rolls          promoted: by merit (no result: old section, then roll), either
//                    "section" — each section on its own, 1, 2, 3 …   or
//                    "class"   — the class merit place, whatever the section
//                  numbers already taken in that section (next session) are skipped.
//                  detained: after the highest roll already in their section, by old roll.
//   checks         no two students with the same roll in one section; rolls 1–9999.
export type PromoAction = "PROMOTE" | "DETAIN" | "GRADUATE";
export const PROMO_ACTIONS: readonly PromoAction[] = ["PROMOTE", "DETAIN", "GRADUATE"];
export type RollMode = "section" | "class";
export const ROLL_MODES: readonly RollMode[] = ["section", "class"];

/** What comes after a class: "next" (same kind of session), "stageEnd" (11 is a college class), "last" (no next class). */
export type Step = "next" | "stageEnd" | "last";

export type PromoResult = { passed: boolean; merit: number | null } | null; // null = no published result

export function defaultAction(result: PromoResult, step: Step): PromoAction {
  if (result && !result.passed) return "DETAIN";
  return step === "next" ? "PROMOTE" : "GRADUATE";
}

/** Which actions are allowed: PROMOTE needs a next class, GRADUATE only at the end of a stage. */
export function allowedActions(step: Step): PromoAction[] {
  return step === "next" ? ["PROMOTE", "DETAIN"] : step === "stageEnd" ? ["GRADUATE", "PROMOTE", "DETAIN"] : ["GRADUATE", "DETAIN"];
}

export type RollRow = { key: number; action: PromoAction; section: string; oldSection: string; oldRoll: number; merit: number | null };

/** Proposed rolls. `taken`: section → rolls already used next session (promote and detain sections are told apart by their names' owner, the caller). */
export function proposeRolls(rows: readonly RollRow[], mode: RollMode, taken: { promote: ReadonlyMap<string, ReadonlySet<number>>; detain: ReadonlyMap<string, ReadonlySet<number>> }): Map<number, number> {
  const out = new Map<number, number>();
  const byOld = (a: RollRow, b: RollRow) => a.oldSection.localeCompare(b.oldSection) || a.oldRoll - b.oldRoll;
  const byMerit = (a: RollRow, b: RollRow) => (a.merit ?? Infinity) - (b.merit ?? Infinity) || byOld(a, b);
  const used = (m: ReadonlyMap<string, ReadonlySet<number>>) => new Map([...m].map(([k, v]) => [k, new Set(v)]));

  const promoted = rows.filter((r) => r.action === "PROMOTE").sort(byMerit);
  const p = used(taken.promote);
  const nextFree = (set: Set<number>, from: number) => {
    let n = from;
    while (set.has(n)) n++;
    return n;
  };
  if (mode === "section") {
    for (const r of promoted) {
      const set = p.get(r.section) ?? new Set<number>();
      const roll = nextFree(set, 1);
      set.add(roll);
      p.set(r.section, set);
      out.set(r.key, roll);
    }
  } else {
    promoted.forEach((r, i) => {
      const set = p.get(r.section) ?? new Set<number>();
      const roll = nextFree(set, i + 1);
      set.add(roll);
      p.set(r.section, set);
      out.set(r.key, roll);
    });
  }

  const d = used(taken.detain);
  for (const r of rows.filter((x) => x.action === "DETAIN").sort(byOld)) {
    const set = d.get(r.section) ?? new Set<number>();
    const roll = Math.max(0, ...set) + 1;
    set.add(roll);
    d.set(r.section, set);
    out.set(r.key, roll);
  }
  return out;
}

export type PlannedRow = { key: number; action: PromoAction; sectionId: number | null; roll: number | null };

/** Problems in the plan itself (the database checks come on top). key → error code. */
export function checkPlan(rows: readonly PlannedRow[]): Map<number, "section" | "roll" | "rollTwice"> {
  const errors = new Map<number, "section" | "roll" | "rollTwice">();
  const seen = new Map<string, number>();
  for (const r of rows) {
    if (r.action === "GRADUATE") continue;
    if (!r.sectionId) {
      errors.set(r.key, "section");
      continue;
    }
    if (!r.roll || !Number.isInteger(r.roll) || r.roll < 1 || r.roll > 9999) {
      errors.set(r.key, "roll");
      continue;
    }
    const k = `${r.sectionId}:${r.roll}`;
    const first = seen.get(k);
    if (first !== undefined) {
      errors.set(r.key, "rollTwice");
      errors.set(first, "rollTwice");
    } else seen.set(k, r.key);
  }
  return errors;
}
