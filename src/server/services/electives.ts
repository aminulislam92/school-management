// Business rule: a student's elective subjects and 4th subject (class 9-12).
//
// A class (and group) offers OPTIONAL subjects. A student ticks the ones they take; one of them
// may be their 4th subject (it only adds a bonus to the GPA), the rest count as main subjects.
// Some subjects may only be the 4th (`fourthOnly`: Agriculture, Home Science). A class/group may
// have a rule: how many to take (`pick`) and whether a 4th is required.
//   Science, class 9 (2012 curriculum): pick 2, 4th required; Higher Math and Biology open,
//   Agriculture and Home Science 4th-only → one of Higher Math/Biology is always a main subject.
// A 4th-only subject may name the one that must then be a main subject (`needs`): a school where
// Agriculture as the 4th means Biology stays and Higher Math goes.
// Pure: no database; ids are the subjects as offered (a two-paper subject as its parent).

export type ElectiveRule = { pick: number; fourthRequired: boolean };
export type Offered = { id: number; fourthOnly: boolean; needs?: number | null };
export type ElectiveError = { field: "electives" | "fourth"; code: "electiveCount" | "fourthRequired" | "fourthOnly" | "fourthNotTaken" | "fourthNeeds"; n?: number; subjectId?: number };

export function checkElectives(chosen: readonly number[], fourth: number | null, offered: readonly Offered[], rule: ElectiveRule | null): ElectiveError | null {
  if (fourth !== null && !chosen.includes(fourth)) return { field: "fourth", code: "fourthNotTaken" };
  if (rule && chosen.length !== rule.pick) return { field: "electives", code: "electiveCount", n: rule.pick };
  if (rule?.fourthRequired && chosen.length > 0 && fourth === null) return { field: "fourth", code: "fourthRequired" };
  const only = chosen.find((id) => id !== fourth && offered.find((o) => o.id === id)?.fourthOnly);
  if (only !== undefined) return { field: "fourth", code: "fourthOnly", subjectId: only };
  const needs = fourth === null ? null : offered.find((o) => o.id === fourth)?.needs;
  if (needs && !chosen.includes(needs)) return { field: "electives", code: "fourthNeeds", subjectId: needs };
  return null;
}

/** The rule for a student: their group's, else the whole class's. */
export const ruleFor = <R extends { groupId: number | null }>(rules: readonly R[], groupId: number | null): R | null =>
  (groupId !== null ? rules.find((r) => r.groupId === groupId) : undefined) ?? rules.find((r) => r.groupId === null) ?? null;

export const PICK_MAX = 6;
