// Business rule: choosing children for a class's seats (online admission, T6.11). Pure.
//
// Only accepted applications (fee in, or a free seat accepted) take part. Each class chooses one way:
//   LOTTERY  every applicant gets a place in a random order. The order comes from a code made
//            at the draw (the seed): place = SHA-256 of "<seed>:<application number>", smallest
//            first. The school publishes the code, so anyone can re-check the order — the office
//            can't move a child up without it showing.
//   EXAM     the admission test's marks, highest first; absent (or no marks) → not ranked.
//   MERIT    SSC GPA (Class Eleven), highest first; no GPA → not ranked.
// A tie keeps the earlier application first (its number). The first `seats` are SELECTED, the
// next `waitlist` WAITING (called in order if a selected child doesn't come), the rest NOT_SELECTED.
// T10.5 quotas: in the same order, each quota first takes its seats from those who claim it (and
// weren't refused); the rest of the seats — with any a quota couldn't fill — go to everyone left,
// in order. Twins together: a twin of a chosen child is chosen too (a seat more), if they are
// ranked. `via` says how: a quota's kind, "TWIN", or null (the general seats).
import { createHash } from "node:crypto";

export type Candidate = { id: number; appNo: string; score: number | null; quota?: string | null; twin?: string | null };
export type Ranked = { id: number; pos: number | null; result: "SELECTED" | "WAITING" | "NOT_SELECTED"; via?: string | null };
export type ChoiceRules = { quotas: { kind: string; seats: number }[]; twins: boolean };

export const WAITLIST_MAX = 500;

const draw = (seed: string, appNo: string) => createHash("sha256").update(`${seed}:${appNo}`).digest("hex");
const byNo = (a: Candidate, b: Candidate) => (a.appNo < b.appNo ? -1 : a.appNo > b.appNo ? 1 : 0);

/** The lottery's order: everyone, by their draw. */
export function lotteryOrder(seed: string, list: readonly Candidate[]): Candidate[] {
  const keyed = list.map((c) => ({ c, k: draw(seed, c.appNo) }));
  keyed.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : byNo(a.c, b.c)));
  return keyed.map((x) => x.c);
}

/** Marks or GPA: highest first, ties by application number; those without a score are left out. */
export function meritOrder(list: readonly Candidate[]): Candidate[] {
  return list.filter((c) => c.score !== null).sort((a, b) => b.score! - a.score! || byNo(a, b));
}

/** Places and results: the ordered ones by place; everyone else not selected, without a place. */
export function splitLists(ordered: readonly Candidate[], all: readonly Candidate[], seats: number, waitlist: number): Ranked[] {
  const placed = new Set(ordered.map((c) => c.id));
  return [
    ...ordered.map((c, i): Ranked => ({ id: c.id, pos: i + 1, result: i < seats ? "SELECTED" : i < seats + waitlist ? "WAITING" : "NOT_SELECTED" })),
    ...all.filter((c) => !placed.has(c.id)).map((c): Ranked => ({ id: c.id, pos: null, result: "NOT_SELECTED" })),
  ];
}

export function choose(how: "LOTTERY" | "EXAM" | "MERIT", list: readonly Candidate[], seats: number, waitlist: number, seed: string, rules?: ChoiceRules): Ranked[] {
  const ordered = how === "LOTTERY" ? lotteryOrder(seed, list) : meritOrder(list);
  if (!rules || (!rules.quotas.some((q) => q.seats > 0) && !rules.twins)) return splitLists(ordered, list, seats, waitlist);
  return splitWithQuotas(ordered, list, seats, waitlist, rules);
}

/** The lists with quotas and twins (T10.5). Places: the chosen in the order, then the waiting, then the rest. */
export function splitWithQuotas(ordered: readonly Candidate[], all: readonly Candidate[], seats: number, waitlist: number, rules: ChoiceRules): Ranked[] {
  const via = new Map<number, string | null>();
  let taken = 0;
  for (const q of rules.quotas) {
    for (const c of ordered) {
      if (taken >= seats || [...via.values()].filter((v) => v === q.kind).length >= q.seats) break;
      if (c.quota === q.kind && !via.has(c.id)) {
        via.set(c.id, q.kind);
        taken++;
      }
    }
  }
  for (const c of ordered) {
    if (taken >= seats) break;
    if (!via.has(c.id)) {
      via.set(c.id, null);
      taken++;
    }
  }
  if (rules.twins) {
    // a pair is linked when either names the other; ranked twins of the chosen come in too (and theirs)
    const linked = (a: Candidate, b: Candidate) => a.id !== b.id && (a.twin === b.appNo || b.twin === a.appNo);
    const queue = ordered.filter((c) => via.has(c.id));
    while (queue.length) {
      const c = queue.shift()!;
      for (const p of ordered) {
        if (!via.has(p.id) && linked(c, p)) {
          via.set(p.id, "TWIN");
          queue.push(p);
        }
      }
    }
  }
  const chosen = ordered.filter((c) => via.has(c.id));
  const rest = ordered.filter((c) => !via.has(c.id));
  const final = [...chosen, ...rest];
  const placed = new Set(final.map((c) => c.id));
  return [
    ...final.map((c, i): Ranked => ({
      id: c.id, pos: i + 1, via: via.get(c.id) ?? null,
      result: via.has(c.id) ? "SELECTED" : i - chosen.length < waitlist ? "WAITING" : "NOT_SELECTED",
    })),
    ...all.filter((c) => !placed.has(c.id)).map((c): Ranked => ({ id: c.id, pos: null, result: "NOT_SELECTED", via: null })),
  ];
}
