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
/**
 * A `needs` counts only when that subject is offered to this student: Agriculture offered to every
 * group needs Biology in Science, but a Business Studies student (no Biology) takes it on its own.
 */
const offeredHas = (offered: readonly { id: number }[], id: number) => offered.some((o) => o.id === id);
export type Offered = { id: number; fourthOnly: boolean; needs?: number | null };
export type ElectiveError = { field: "electives" | "fourth"; code: "electiveCount" | "fourthRequired" | "fourthOnly" | "fourthNotTaken" | "fourthNeeds"; n?: number; subjectId?: number };

export function checkElectives(chosen: readonly number[], fourth: number | null, offered: readonly Offered[], rule: ElectiveRule | null): ElectiveError | null {
  if (fourth !== null && !chosen.includes(fourth)) return { field: "fourth", code: "fourthNotTaken" };
  if (rule && chosen.length !== rule.pick) return { field: "electives", code: "electiveCount", n: rule.pick };
  if (rule?.fourthRequired && chosen.length > 0 && fourth === null) return { field: "fourth", code: "fourthRequired" };
  const only = chosen.find((id) => id !== fourth && offered.find((o) => o.id === id)?.fourthOnly);
  if (only !== undefined) return { field: "fourth", code: "fourthOnly", subjectId: only };
  const needs = fourth === null ? null : offered.find((o) => o.id === fourth)?.needs;
  if (needs && offeredHas(offered, needs) && !chosen.includes(needs)) return { field: "electives", code: "fourthNeeds", subjectId: needs };
  return null;
}

/** The rule for a student: their group's, else the whole class's. */
export const ruleFor = <R extends { groupId: number | null }>(rules: readonly R[], groupId: number | null): R | null =>
  (groupId !== null ? rules.find((r) => r.groupId === groupId) : undefined) ?? rules.find((r) => r.groupId === null) ?? null;

export const PICK_MAX = 6;

// ── For the forms (live, before saving): what may still be ticked, and what may be the 4th ──

const onlyOf = (offered: readonly Offered[], id: number) => !!offered.find((o) => o.id === id)?.fourthOnly;

/** Which of a student's chosen subjects could be their 4th: every other one may be a main subject, and the one it `needs` is taken. */
export function fourthChoices(chosen: readonly number[], offered: readonly Offered[]): number[] {
  return chosen.filter((f) => {
    if (chosen.some((id) => id !== f && onlyOf(offered, id))) return false;
    const needs = offered.find((o) => o.id === f)?.needs;
    return !needs || !offeredHas(offered, needs) || chosen.includes(needs);
  });
}

/** A whole choice passes checkElectives with some 4th (or none, when that is allowed). */
function choiceOk(chosen: readonly number[], offered: readonly Offered[], rule: ElectiveRule | null): boolean {
  if (rule && chosen.length !== rule.pick) return false;
  const fourths = fourthChoices(chosen, offered);
  if (fourths.length > 0) return true;
  return !(rule?.fourthRequired && chosen.length > 0) && !chosen.some((id) => onlyOf(offered, id));
}

/**
 * May a student who has ticked `chosen` also tick `id`? Only while under the rule's `pick`, and only
 * if the ticks can still end in a valid choice (Science: after Higher Math, Agriculture that needs
 * Biology can't come in — there's no room left for Biology). Tries the other offered subjects (a few).
 */
export function canTick(chosen: readonly number[], id: number, offered: readonly Offered[], rule: ElectiveRule | null): boolean {
  const next = [...chosen, id];
  if (rule && next.length > rule.pick) return false;
  const rest = offered.map((o) => o.id).filter((x) => !next.includes(x));
  const room = rule ? rule.pick - next.length : rest.length;
  // every way of adding up to `room` more (exactly `room` with a rule)
  const grow = (from: number, picked: number[]): boolean => {
    const all = [...next, ...picked];
    if ((!rule || picked.length === room) && choiceOk(all, offered, rule)) return true;
    if (picked.length === room) return false;
    for (let i = from; i < rest.length; i++) if (grow(i + 1, [...picked, rest[i]])) return true;
    return false;
  };
  return grow(0, []);
}

// ── The board's own rule, when the school named none ──

/**
 * SSC (class 9–10 Science, national curriculum): Agriculture (134) or Home Science (151) as the 4th
 * keeps Biology (138) a main subject — so with "pick 2" Higher Math can't come in with them.
 * Board subject codes. Used only when the school didn't name a subject itself
 * (ClassSubject.fourthNeedsId) and Biology is offered alongside.
 */
export const BOARD_FOURTH_NEEDS: Readonly<Record<string, string>> = { "134": "138", "151": "138" };

/** The subject that must be a main one when this (4th-only) one is the 4th: the school's, else the board's, else none. */
export function neededFor(own: number | null | undefined, code: string, fourthOnly: boolean, alongside: readonly { id: number; code: string }[]): number | null {
  if (own) return own;
  const want = fourthOnly ? BOARD_FOURTH_NEEDS[code] : undefined;
  return (want && alongside.find((o) => o.code === want)?.id) || null;
}

// ── One class and group's choice, from the school's whole list (forms and the application check) ──

export type OfferedElective = Offered & { classId: number; groupId: number | null; code: string; nameBn: string; nameEn: string };
export type ClassRule = ElectiveRule & { classId: number; groupId: number | null };

/** What a student of this class (and group) may choose from, and their rule (the group's, else the class's). */
export function offerFor(list: readonly OfferedElective[], rules: readonly ClassRule[], classId: number, groupId: number | null) {
  const offered = list.filter((e) => e.classId === classId && (e.groupId === null || e.groupId === groupId));
  const r = ruleFor(rules.filter((x) => x.classId === classId), groupId);
  return { offered, rule: r ? { pick: r.pick, fourthRequired: r.fourthRequired } : null };
}
