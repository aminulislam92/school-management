import { describe, expect, it } from "vitest";
import { monthlyPaisa, platformSummary, type SchoolSubs } from "./platform-summary";

const NOW = new Date("2026-11-20T06:00:00Z");
const D = (s: string) => new Date(s);
type Plan = { price: string; billingCycle: "MONTHLY" | "YEARLY" };
const monthly: Plan = { price: "500.00", billingCycle: "MONTHLY" };
const yearly: Plan = { price: "6000.00", billingCycle: "YEARLY" };
const sub = (id: number, status: "TRIAL" | "ACTIVE" | "GRACE" | "SUSPENDED", startsAt: string, endsAt: string, plan = monthly, graceEndsAt: Date | null = null) =>
  ({ id, status, startsAt: D(startsAt), endsAt: D(endsAt), graceEndsAt, plan });

const schools: SchoolSubs[] = [
  { id: 1, subs: [sub(1, "ACTIVE", "2026-10-31T18:00:00Z", "2026-12-31T17:59:59Z")] }, // paid
  { id: 2, subs: [sub(2, "ACTIVE", "2026-01-01T00:00:00Z", "2027-01-01T00:00:00Z", yearly)] }, // paid, yearly
  { id: 3, subs: [sub(3, "TRIAL", "2026-11-01T00:00:00Z", "2026-12-15T00:00:00Z")] }, // trial
  { id: 4, subs: [sub(4, "TRIAL", "2026-11-01T00:00:00Z", "2026-11-23T17:59:59Z")] }, // trial ending
  { id: 5, subs: [sub(5, "ACTIVE", "2026-10-20T00:00:00Z", "2026-11-25T17:59:59Z")] }, // paid ending
  { id: 6, subs: [sub(6, "ACTIVE", "2026-10-01T00:00:00Z", "2026-11-17T17:59:59Z")] }, // grace (from the dates)
  { id: 7, subs: [sub(7, "SUSPENDED", "2026-09-01T00:00:00Z", "2026-10-01T00:00:00Z")] }, // view-only
  { id: 8, subs: [] }, // none
];

describe("platformSummary", () => {
  const r = platformSummary(schools, NOW);
  it("one group per school", () => {
    expect(r.counts).toEqual({ paid: 2, trial: 1, ending: 2, grace: 1, viewOnly: 1, none: 1 });
  });
  it("monthly income from paying schools (yearly counts a twelfth; trials don't count)", () => {
    expect(monthlyPaisa(yearly)).toBe(50000);
    expect(r.mrrPaisa).toBe(50000 + 50000 + 50000); // 1, 2 and 5 (paid, about to renew)
  });
  it("whom to call, most urgent first", () => {
    expect(r.watch.map((w) => [w.id, w.group])).toEqual([[7, "viewOnly"], [6, "grace"], [4, "ending"], [5, "ending"], [8, "none"]]);
  });
});
