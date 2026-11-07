import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { choose, lotteryOrder, meritOrder, splitLists, type Candidate } from "./admission-selection";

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
