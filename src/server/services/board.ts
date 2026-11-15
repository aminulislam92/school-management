// Irregular SSC / HSC candidates (board exams): the rules, as pure functions with unit tests.
//
//   - the board class: SSC is the last class of the school level (class 10), HSC the last of
//     the college level (class 12)
//   - what the board allows (its form fill-up notice, 2027): a candidate who FAILED last year
//     sits 1–4 failed subjects (or all), two years ago 1–3, older (registration renewed) only 1;
//     the 4th subject is never counted or sat in a partial form; NOT_SAT, IMPROVEMENT and EXPELLED
//     sit all subjects; IMPROVEMENT only the year after passing. The board changes these each
//     year, so they are WARNINGS for the office, never a refusal.
//   - the fee: the school's amount for the kind, plus so much a subject for a partial candidate
//   - rolls: an irregular's roll in the school's own exams starts at 901 in the section, out of
//     the regulars' way
import type { BoardCandidateKind, BoardExam, Level } from "@prisma/client";
import { fromPaisa, toPaisa, type Money } from "./fees";

export const BOARD_EXAMS = ["SSC", "HSC"] as const satisfies readonly BoardExam[];
export const CANDIDATE_KINDS = ["FAILED", "NOT_SAT", "IMPROVEMENT", "EXPELLED"] as const satisfies readonly BoardCandidateKind[];
export const IRREGULAR_ROLL_START = 901;

/** The class a board exam is sat from: the highest class of its level; null when the school has none. */
export function boardClassOf<C extends { id: number; level: Level; order: number }>(exam: BoardExam, classes: readonly C[]): C | null {
  const level: Level = exam === "SSC" ? "SECONDARY" : "HIGHER_SECONDARY";
  return classes.filter((c) => c.level === level).sort((a, b) => b.order - a.order)[0] ?? null;
}

/** Kinds that always sit every subject. */
export const sitsAll = (kind: BoardCandidateKind) => kind !== "FAILED";

export type CandidateWarning =
  | { code: "tooManySubjects"; max: number }
  | { code: "noSubjects" }
  | { code: "fourthInPartial" }
  | { code: "prevYear" }
  | { code: "improvementYear" }
  | { code: "noRegNo" };

/**
 * What the office should look at again before the board's form: the board's own limits for the
 * kind and the year last sat. `fourthId`: the candidate's 4th subject (a partial form can't have it).
 */
export function candidateWarnings(c: {
  kind: BoardCandidateKind; examYear: number; prevYear: number | null; allSubjects: boolean; subjectIds: readonly number[]; fourthId: number | null; regNo: string | null;
}): CandidateWarning[] {
  const out: CandidateWarning[] = [];
  if (!c.regNo) out.push({ code: "noRegNo" });
  if (c.kind === "IMPROVEMENT" && c.prevYear !== null && c.prevYear !== c.examYear - 1) out.push({ code: "improvementYear" });
  if (c.kind !== "FAILED" || c.allSubjects) return out;
  if (c.prevYear === null || c.prevYear >= c.examYear) {
    out.push({ code: "prevYear" });
    return out;
  }
  const max = c.prevYear === c.examYear - 1 ? 4 : c.prevYear === c.examYear - 2 ? 3 : 1;
  if (c.subjectIds.length === 0) out.push({ code: "noSubjects" });
  else if (c.subjectIds.length > max) out.push({ code: "tooManySubjects", max });
  if (c.fourthId !== null && c.subjectIds.includes(c.fourthId)) out.push({ code: "fourthInPartial" });
  return out;
}

/** The school's fee for a candidate from its rule: the amount, plus per subject when they sit only some. */
export function candidateFee(rule: { amount: Money; perSubject: Money } | null, allSubjects: boolean, subjects: number): Money {
  if (!rule) return "0.00";
  return fromPaisa(toPaisa(rule.amount) + (allSubjects ? 0 : toPaisa(rule.perSubject) * subjects));
}

/** The next free irregular roll in a section (901, 902 …), given the rolls already used there. */
export function nextIrregularRoll(taken: readonly number[]): number {
  const used = new Set(taken);
  let r = IRREGULAR_ROLL_START;
  while (used.has(r)) r++;
  return r;
}

/** "2023-24": a registration session as the board writes it. */
export const REG_SESSION = /^\d{4}-\d{2}$/;
