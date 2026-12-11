// npm test — the demo steps (T22.3): each once, each with its name and help in both languages; a
// result shortened to a few numbers.
import { describe, expect, it } from "vitest";
import bn from "../../../messages/bn.json";
import en from "../../../messages/en.json";
import { DEMO_STEPS, isDemoStep, summary } from "./demo-steps";

describe("demo steps (T22.3)", () => {
  it("each once, students first, notifications last; named in both languages", () => {
    expect(new Set(DEMO_STEPS).size).toBe(DEMO_STEPS.length);
    expect([DEMO_STEPS[0], DEMO_STEPS.at(-1)]).toEqual(["students", "notifications"]);
    for (const m of [bn, en]) {
      const steps = m.demoFill.steps as Record<string, { name: string; needs: string }>;
      expect(Object.keys(steps).sort()).toEqual([...DEMO_STEPS].sort());
      for (const s of DEMO_STEPS) expect(steps[s].name && steps[s].needs).toBeTruthy();
    }
    expect(isDemoStep("finance")).toBe(true);
    expect(isDemoStep("clear")).toBe(false);
  });

  it("a result: numbers, yes/no, short words; lists counted; the rest left out", () => {
    expect(summary({ added: 3, skipped: false, mode: "WEEKLY", families: ["ক", "খ"], excel: [{ buffer: 1 }], long: "x".repeat(41), nested: { a: 1 } })).toEqual({ added: 3, skipped: false, mode: "WEEKLY", families: 2, excel: 1 });
    expect(summary(null)).toEqual({});
  });
});
