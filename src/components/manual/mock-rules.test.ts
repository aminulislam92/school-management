// npm test — the manual's practice screen (T24.2): parts placed in %, presses move on or show where.
import { describe, expect, it } from "vitest";
import { press, START, toPercent } from "./mock-rules";

describe("practice screen", () => {
  it("places a part in % of the picture", () => {
    expect(toPercent({ x: 128, y: 100, w: 256, h: 50 }, 1280, 1000)).toEqual({ left: "10%", top: "10%", width: "20%", height: "5%" });
  });

  it("the right place moves on, a wrong one shows where, the last one finishes", () => {
    const missed = press(START, false, 2);
    expect(missed).toEqual({ at: 0, missed: true, done: false });
    const next = press(missed, true, 2);
    expect(next).toEqual({ at: 1, missed: false, done: false });
    const done = press(next, true, 2);
    expect(done).toEqual({ at: 1, missed: false, done: true });
    expect(press(done, false, 2)).toBe(done);
  });
});
