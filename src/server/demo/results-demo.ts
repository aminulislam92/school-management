// Demo marks for testing results (npm run demo:results): ordinary-looking marks for everyone, and
// a few students per class whose marks are planned so their result is known before it is made —
// "all parts at 90%" must come out GPA 5.00, "written one below its pass mark" must fail, … The
// expected results are worked out here from the plan (the percent of each subject, its grade on
// the school's scale, the GPA rules of services/gpa.ts) and written to a README for the person
// testing; a test checks them against the real result processing.
// Pure: no database.
import { gradeFor, letterForGpa, type GradeBand } from "@/server/services/gpa";

export type Part = "written" | "mcq" | "practical";
export type Split = { writtenFull: number; writtenPass: number; mcqFull: number; mcqPass: number; practicalFull: number; practicalPass: number };
export type DemoMark = { written: number | null; mcq: number | null; practical: number | null; absent: boolean };

export const PARTS: readonly Part[] = ["written", "mcq", "practical"];
export const partsOf = (s: Split) => PARTS.filter((p) => s[`${p}Full`] > 0);

/** The planned students, in this order (the first rolls of a class's first section). */
export const KNOWN_CASES = ["allAPlus", "partFail", "absent", "allAMinus", "fourthBonus", "fourthFail", "weighted"] as const;
export type KnownCase = (typeof KNOWN_CASES)[number];

export const CASE_TEXT: Record<KnownCase, { plan: string; why: string }> = {
  allAPlus: { plan: "সব বিষয়ের সব অংশে ৯০%", why: "সব বিষয়ে A+; ৪র্থ বিষয়ের বোনাস থাকলেও জিপিএ ৫.০০-এর বেশি হয় না" },
  partFail: { plan: "সব বিষয়ে ৭৫%, কিন্তু একটি বিষয়ের লিখিত অংশে পাস নম্বরের ১ কম", why: "মোটে পাস নম্বর থাকলেও একটি অংশে ফেল = ওই বিষয়ে F = পুরো রেজাল্ট ফেল, জিপিএ ০.০০" },
  absent: { plan: "সব বিষয়ে ৭৫%, একটি বিষয়ে অনুপস্থিত", why: "অনুপস্থিত = ওই বিষয়ে F = ফেল, জিপিএ ০.০০" },
  allAMinus: { plan: "সব বিষয়ে (৪র্থ বিষয়সহ) ৬০%", why: "সব বিষয়ে A- (৩.৫); ৪র্থ বিষয়ে A- হলে বোনাস ৩.৫ − ২ = ১.৫" },
  fourthBonus: { plan: "আবশ্যিক বিষয়ে ৭৫%, ৪র্থ বিষয়ে ৮৫%", why: "আবশ্যিকে A (৪); ৪র্থ বিষয়ে A+ (৫) → বোনাস ৫ − ২ = ৩, ভাগ হবে আবশ্যিক বিষয়ের সংখ্যা দিয়ে" },
  fourthFail: { plan: "আবশ্যিক বিষয়ে ৭৫%, ৪র্থ বিষয়ে ২০%", why: "৪র্থ বিষয়ে ফেল করলে রেজাল্ট ফেল হয় না, শুধু বোনাস নেই: জিপিএ ৪.০০" },
  weighted: { plan: "অর্ধবার্ষিকে সব বিষয়ে ৫০%, বার্ষিকে ৯০%", why: "৩০% × ৫০ + ৭০% × ৯০ = ৭৮% → A (৪); ৪র্থ বিষয়েও ৭৮% → বোনাস ২" },
};

/** The percent a case plans for one subject in one exam (null = absent). */
function casePercent(c: KnownCase, exam: "half" | "annual", isFourth: boolean): number | null {
  switch (c) {
    case "allAPlus": return 90;
    case "partFail": return 75;
    case "absent": return 75;
    case "allAMinus": return 60;
    case "fourthBonus": return isFourth ? 85 : 75;
    case "fourthFail": return isFourth ? 20 : 75;
    case "weighted": return exam === "half" ? 50 : 90;
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const at = (s: Split, p: Part, percent: number) => r2((s[`${p}Full`] * percent) / 100);

/**
 * One planned student's marks for one paper. `target`: this subject is the one the case breaks
 * (partFail: its written part one below the pass mark — the paper must have another part, so the
 * total can still pass; absent: absent in it — in every exam, so a weighted result fails too).
 */
export function knownMark(c: KnownCase, exam: "half" | "annual", split: Split, isFourth: boolean, target: boolean): DemoMark {
  if (c === "absent" && target) return { written: null, mcq: null, practical: null, absent: true };
  const percent = casePercent(c, exam, isFourth)!;
  const m: DemoMark = { written: null, mcq: null, practical: null, absent: false };
  for (const p of partsOf(split)) m[p] = at(split, p, percent);
  if (c === "partFail" && target) m.written = split.writtenPass - 1;
  return m;
}

/** Can this paper be the one a partFail student fails on its written part? */
export const canFailWritten = (s: Split) => s.writtenPass > 0 && partsOf(s).length > 1;

export type Expected = { passed: boolean; gpa: string; letter: string };

/**
 * A planned student's result, from the plan: every compulsory subject at the case's percent
 * (the grade on the school's scale), the 4th adding what is above 2, GPA rounded to two decimals
 * and at most 5.00. `compulsory`: how many compulsory subjects they sit (a two-paper subject once).
 */
export function expectedFor(c: KnownCase, compulsory: number, hasFourth: boolean, scale: readonly GradeBand[], weightedClass: boolean): Expected {
  const fail = { passed: false, gpa: "0.00", letter: letterForGpa(0, scale) ?? "F" };
  if (c === "partFail" || c === "absent") return fail;
  const pct = (isFourth: boolean) => (c === "weighted" && weightedClass ? r2(0.3 * 50 + 0.7 * 90) : casePercent(c, "annual", isFourth)!);
  const point = (p: number) => gradeFor(p, scale)?.point ?? 0;
  const mainPoint = point(pct(false));
  const bonus = hasFourth ? Math.max(0, point(pct(true)) - 2) : 0;
  const points = Math.round(mainPoint * 100) * compulsory + Math.round(bonus * 100);
  const gpa = Math.min(5, Math.round(points / compulsory) / 100);
  return { passed: true, gpa: gpa.toFixed(2), letter: letterForGpa(gpa, scale) ?? "" };
}

// ── Everyone else: ordinary marks ──────────────────────────────────────

export function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // roughly bell-shaped: the mean of three
  const bell = (mean: number, spread: number) => mean + ((next() + next() + next()) / 3 - 0.5) * 2 * spread;
  return { next, bell };
}
export type Rand = ReturnType<typeof random>;

/** A student's level (their usual percent): most 45–85, a few weaker or top. */
export const ability = (r: Rand) => Math.max(18, Math.min(97, r.bell(64, 34)));

/**
 * One ordinary student's marks for one paper: around their level, each part a little different,
 * whole numbers, never above the part's full marks; about 2 in 100 absent.
 */
export function ordinaryMark(r: Rand, level: number, split: Split): DemoMark {
  if (r.next() < 0.02) return { written: null, mcq: null, practical: null, absent: true };
  const subject = level + r.bell(0, 14);
  const m: DemoMark = { written: null, mcq: null, practical: null, absent: false };
  for (const p of partsOf(split)) {
    const full = split[`${p}Full`];
    const percent = Math.max(0, Math.min(100, subject + r.bell(p === "practical" ? 12 : 0, 10)));
    m[p] = Math.min(full, Math.round((full * percent) / 100));
  }
  return m;
}
