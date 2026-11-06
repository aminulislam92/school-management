import { describe, expect, it } from "vitest";
import { operatorOf, pickSim, type SimState } from "./sim-picker";

const sim = (id: number, operator: SimState["operator"], sentToday = 0, over: Partial<SimState> = {}): SimState => ({ id, operator, dailyLimit: 190, perMinute: 10, sentToday, lastMinute: 0, ...over });

describe("operator from the number", () => {
  it("knows the Bangladeshi prefixes", () => {
    expect(["01712345678", "01312345678", "01812345678", "01612345678", "01912345678", "01412345678", "01512345678", "+8801712345678", "01112345678"].map(operatorOf)).toEqual(["GP", "GP", "ROBI", "ROBI", "BANGLALINK", "BANGLALINK", "TELETALK", "GP", null]);
  });
});

describe("picking a SIM", () => {
  it("the recipient's operator first, then the least used today", () => {
    const sims = [sim(1, "GP", 100), sim(2, "ROBI", 10), sim(3, "GP", 50)];
    expect(pickSim(sims, "01712345678", 1)?.id).toBe(3);
    expect(pickSim(sims, "01812345678", 1)?.id).toBe(2);
    expect(pickSim(sims, "01912345678", 1)?.id).toBe(2); // no Banglalink SIM: least used
  });
  it("190 reached → the next SIM; counted in parts", () => {
    const sims = [sim(1, "GP", 189), sim(2, "GP", 190), sim(3, "ROBI", 150)];
    expect(pickSim(sims, "01712345678", 1)?.id).toBe(1);
    expect(pickSim(sims, "01712345678", 2)?.id).toBe(3); // 189 + 2 > 190
    expect(pickSim([sim(1, "GP", 189)], "01712345678", 2)).toBeNull();
  });
  it("per-minute limit", () => {
    expect(pickSim([sim(1, "GP", 0, { lastMinute: 10 }), sim(2, "ROBI", 100)], "01712345678", 1)?.id).toBe(2);
  });
});
