import { describe, expect, it } from "vitest";
import { margin, moneyBySchool, totals } from "./profit";

describe("SMS money", () => {
  const usage = [
    { schoolId: 1, driver: "MOBILE_GATEWAY" as const, parts: 1000, credits: 1000, costPaisa: 10_000, messages: 700 },
    { schoolId: 1, driver: "PROVIDER_API" as const, parts: 100, credits: 100, costPaisa: 2_500, messages: 80 },
    { schoolId: 2, driver: "PROVIDER_API" as const, parts: 200, credits: 200, costPaisa: 5_000, messages: 200 },
  ];
  const purchases = [{ schoolId: 1, credits: 2000, amountPaisa: 80_000 }, { schoolId: 3, credits: 500, amountPaisa: 20_000 }];
  const rows = moneyBySchool(usage, purchases, 40);

  it("earned at the credit price; cost by way; profit; cash from packages", () => {
    const one = rows.find((r) => r.schoolId === 1)!;
    // 1100 credits × ৳0.40 = ৳440; cost ৳100 (phones) + ৳25 (provider) → profit ৳315
    expect([one.earned, one.phoneCost, one.providerCost, one.profit, one.cash, one.boughtCredits]).toEqual([44_000, 10_000, 2_500, 31_500, 80_000, 2000]);
    expect(rows.find((r) => r.schoolId === 2)!.profit).toBe(8_000 - 5_000);
    expect(rows.find((r) => r.schoolId === 3)).toMatchObject({ parts: 0, profit: 0, cash: 20_000 }); // bought, sent nothing yet
    expect(rows.map((r) => r.schoolId)).toEqual([1, 2, 3]); // most profitable first
  });

  it("totals and margin", () => {
    const t = totals(rows);
    expect([t.parts, t.earned, t.cost, t.profit, t.cash]).toEqual([1300, 52_000, 17_500, 34_500, 100_000]);
    expect(margin(t.profit, t.earned)).toBeCloseTo(0.6635, 3);
    expect(margin(0, 0)).toBe(0);
  });
});
