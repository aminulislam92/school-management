// Irregular board candidates on the old curriculum (T8.8). No database, so it has tests.
//
// A subject the board class no longer has (switched off, or not in its setup) can still be on
// an irregular candidate's list. The school's own exams then get it as an "irregular only" exam
// subject: only candidates who sit it are on its sheet; regular students never sit it.
//   which     per class, the candidates' subjects that aren't in the class's setup (a two-paper
//             subject: both papers), minus what the exam already has
//   split     the subject's own old split (Subject.oldSplit), else what it last had in an exam,
//             else 100 written (pass 33)
import { toEnglishDigits } from "@/lib/bangla";
import { checkSplit, PARTS, withPass, type MarksSplit } from "@/server/services/marks-split";

export const DEFAULT_OLD_SPLIT: MarksSplit = withPass({ writtenFull: 100, mcqFull: 0, practicalFull: 0 });
const KEYS = ["writtenFull", "writtenPass", "mcqFull", "mcqPass", "practicalFull", "practicalPass"] as const;

/** A stored split (JSON) → a valid split, or null. */
export function readSplit(stored: unknown): MarksSplit | null {
  if (!stored || typeof stored !== "object") return null;
  const o = stored as Record<string, unknown>;
  if (!KEYS.every((k) => Number.isInteger(o[k]))) return null;
  const s = Object.fromEntries(KEYS.map((k) => [k, o[k] as number])) as MarksSplit;
  return checkSplit(s) ? null : s;
}

/** The split to use: the subject's own, else the last one it had in an exam, else 100 written. */
export const splitFor = (own: unknown, last: MarksSplit | null): MarksSplit => readSplit(own) ?? last ?? DEFAULT_OLD_SPLIT;

/**
 * The subject's old-split form: `<part>Full` (empty = 0) and `<part>Pass` (empty = 33%).
 * "clear" = all empty: forget the split (null).
 */
export function parseSplitForm(f: Record<string, string>): { ok: true; split: MarksSplit | null } | { ok: false; error: string } {
  const raw = Object.fromEntries(KEYS.map((k) => [k, toEnglishDigits(f[k] ?? "").trim()]));
  if (KEYS.every((k) => raw[k] === "")) return { ok: true, split: null };
  if (KEYS.some((k) => raw[k] !== "" && !/^\d{1,3}$/.test(raw[k]))) return { ok: false, error: "negative" };
  const n = (k: string) => (raw[k] === "" ? null : Number(raw[k]));
  const split = withPass(
    { writtenFull: n("writtenFull") ?? 0, mcqFull: n("mcqFull") ?? 0, practicalFull: n("practicalFull") ?? 0 },
    Object.fromEntries(PARTS.map((p) => [`${p}Pass`, n(`${p}Pass`)])) as Partial<Record<`${(typeof PARTS)[number]}Pass`, number | null>>,
  );
  const bad = checkSplit(split);
  return bad ? { ok: false, error: bad.error } : { ok: true, split };
}

export type ExtraPlan = { classId: number; subjectId: number };

/**
 * Which "irregular only" exam subjects an exam needs.
 *   candidates  irregular candidates with their own list: class and subjects (a two-paper one as its parent)
 *   setup       the classes' setup rows (subject and, for a paper, its parent)
 *   papers      for two-paper subjects: parent → its papers
 *   existing    what the exam already has
 */
export function irregularExtras(
  candidates: readonly { classId: number; subjectIds: readonly number[] }[],
  setup: readonly { classId: number; subjectId: number; paperOfId: number | null }[],
  papers: ReadonlyMap<number, readonly number[]>,
  existing: readonly { classId: number; subjectId: number }[],
): ExtraPlan[] {
  const inSetup = new Set(setup.flatMap((r) => [`${r.classId}:${r.subjectId}`, ...(r.paperOfId ? [`${r.classId}:${r.paperOfId}`] : [])]));
  const have = new Set(existing.map((e) => `${e.classId}:${e.subjectId}`));
  const out: ExtraPlan[] = [];
  for (const c of candidates) {
    for (const id of c.subjectIds) {
      if (inSetup.has(`${c.classId}:${id}`)) continue;
      for (const subjectId of papers.get(id) ?? [id]) {
        const k = `${c.classId}:${subjectId}`;
        if (have.has(k)) continue;
        have.add(k);
        out.push({ classId: c.classId, subjectId });
      }
    }
  }
  return out;
}
