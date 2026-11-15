// The candidate list's filters from the address (?exam=SSC&year=2027&kind=FAILED&stage=…&fee=due&q=…),
// read the same way by the page and its Excel / PDF. Never throws: anything odd is ignored.
import type { BoardCandidateKind, BoardCandidateStage, BoardExam } from "@prisma/client";
import { toEnglishDigits } from "@/lib/bangla";
import { BOARD_EXAMS, CANDIDATE_KINDS } from "@/server/services/board";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const STAGE_LIST = ["APPLIED", "FORM_FILLED", "ADMIT_CARD", "RESULT"] as const satisfies readonly BoardCandidateStage[];

export type CandidateQuery = { exam: BoardExam; examYear: number | null; kind: BoardCandidateKind | null; stage: BoardCandidateStage | null; fee: "due" | "paid" | null; q: string };

export function parseCandidateParams(p: Params): CandidateQuery {
  const exam = one(p.exam).toUpperCase();
  const year = toEnglishDigits(one(p.year)).trim();
  const kind = one(p.kind);
  const stage = one(p.stage);
  const fee = one(p.fee);
  return {
    exam: (BOARD_EXAMS as readonly string[]).includes(exam) ? (exam as BoardExam) : "SSC",
    examYear: /^\d{4}$/.test(year) ? Number(year) : null,
    kind: (CANDIDATE_KINDS as readonly string[]).includes(kind) ? (kind as BoardCandidateKind) : null,
    stage: (STAGE_LIST as readonly string[]).includes(stage) ? (stage as BoardCandidateStage) : null,
    fee: fee === "due" || fee === "paid" ? fee : null,
    q: one(p.q).trim().replace(/\s+/g, " ").slice(0, 60),
  };
}

/** The same list's address with some filters changed (defaults left out). */
export function candidateHref(q: CandidateQuery, change: Partial<CandidateQuery> = {}, base = "/admin/board-exams"): string {
  const x = { ...q, ...change };
  const sp = new URLSearchParams();
  sp.set("exam", x.exam);
  if (x.examYear) sp.set("year", String(x.examYear));
  if (x.kind) sp.set("kind", x.kind);
  if (x.stage) sp.set("stage", x.stage);
  if (x.fee) sp.set("fee", x.fee);
  if (x.q) sp.set("q", x.q);
  return `${base}?${sp.toString()}`;
}

/** The year a board exam is sat for, by default: next year from July (forms are filled in Nov–Dec). */
export function defaultExamYear(todayYmd: string): number {
  const y = Number(todayYmd.slice(0, 4));
  return Number(todayYmd.slice(5, 7)) >= 7 ? y + 1 : y;
}
