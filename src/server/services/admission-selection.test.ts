import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { choose, lotteryOrder, meritOrder, splitLists, splitWithQuotas, type Candidate } from "./admission-selection";

const c = (id: number, score: number | null = null): Candidate => ({ id, appNo: `2027-${String(id).padStart(4, "0")}`, score });

describe("choosing for a class", () => {
  it("the lottery: same code → same order; anyone can re-check it", () => {
    const list = [c(1), c(2), c(3), c(4), c(5)];
    const a = lotteryOrder("abc", list).map((x) => x.id);
    expect(lotteryOrder("abc", [...list].reverse()).map((x) => x.id)).toEqual(a); // the order given doesn't matter
    expect(lotteryOrder("xyz", list).map((x) => x.id)).not.toEqual(a);
    const byHand = [...list].sort((p, q) => createHash("sha256").update(`abc:${p.appNo}`).digest("hex").localeCompare(createHash("sha256").update(`abc:${q.appNo}`).digest("hex")));
    expect(byHand.map((x) => x.id)).toEqual(a);
  });
  it("marks / GPA: highest first, a tie by the earlier application, absent left out", () => {
    expect(meritOrder([c(1, 70), c(2, 85.5), c(3, null), c(4, 85.5), c(5, 0)]).map((x) => x.id)).toEqual([2, 4, 1, 5]);
  });
  it("seats, then the waiting list, then the rest; the unranked get no place", () => {
    const all = [c(1, 90), c(2, 80), c(3, 70), c(4, 60), c(5, null)];
    expect(splitLists(meritOrder(all), all, 2, 1)).toEqual([
      { id: 1, pos: 1, result: "SELECTED" },
      { id: 2, pos: 2, result: "SELECTED" },
      { id: 3, pos: 3, result: "WAITING" },
      { id: 4, pos: 4, result: "NOT_SELECTED" },
      { id: 5, pos: null, result: "NOT_SELECTED" },
    ]);
  });
  it("more seats than children: all selected", () => {
    expect(choose("LOTTERY", [c(1), c(2)], 10, 5, "s").map((r) => r.result)).toEqual(["SELECTED", "SELECTED"]);
    expect(choose("EXAM", [], 10, 5, "s")).toEqual([]);
  });
});

describe("quotas and twins (T10.5)", () => {
  const q = (id: number, score: number, quota: string | null = null, twin: string | null = null): Candidate => ({ ...c(id, score), quota, twin });
  // in merit order: 1 2 3 4 5 6
  const all = [q(1, 99), q(2, 98), q(3, 97, "FREEDOM_FIGHTER"), q(4, 96), q(5, 95, "CATCHMENT"), q(6, 94, "CATCHMENT")];
  const run = (seats: number, waitlist: number, quotas: { kind: string; seats: number }[], twins = false, list = all) =>
    splitWithQuotas(meritOrder(list), list, seats, waitlist, { quotas, twins }).map((r) => [r.id, r.result, r.via ?? null]);

  it("each quota first takes its seats from its claimants in order; the rest go to everyone left", () => {
    expect(run(3, 1, [{ kind: "CATCHMENT", seats: 1 }, { kind: "FREEDOM_FIGHTER", seats: 1 }])).toEqual([
      [1, "SELECTED", null], [3, "SELECTED", "FREEDOM_FIGHTER"], [5, "SELECTED", "CATCHMENT"],
      [2, "WAITING", null], [4, "NOT_SELECTED", null], [6, "NOT_SELECTED", null],
    ]);
  });

  it("a quota nobody claims gives its seats to the general list", () => {
    expect(run(2, 0, [{ kind: "DISABLED", seats: 1 }]).filter((r) => r[1] === "SELECTED")).toEqual([[1, "SELECTED", null], [2, "SELECTED", null]]);
  });

  it("twins together: a ranked twin of a chosen child comes in with a seat more", () => {
    const list = [q(1, 99, null, "2027-0006"), q(2, 98), q(3, 97), q(6, 50)];
    expect(run(1, 1, [], true, list)).toEqual([[1, "SELECTED", null], [6, "SELECTED", "TWIN"], [2, "WAITING", null], [3, "NOT_SELECTED", null]]);
    // switched off: no extra seat
    expect(run(1, 1, [{ kind: "DISABLED", seats: 0 }], false, list).filter((r) => r[1] === "SELECTED")).toEqual([[1, "SELECTED", null]]);
  });

  it("no quota seats and no twins: the same as before", () => {
    expect(choose("MERIT", all, 2, 1, "", { quotas: [], twins: false })).toEqual(splitLists(meritOrder(all), all, 2, 1));
  });
});
