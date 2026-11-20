import { describe, expect, it } from "vitest";
import { daily, funnel, money, people, type DashApp } from "./admission-dashboard";

const pay = (purpose: "APPLICATION" | "ADMISSION", method: string, amount: string, status = "VERIFIED") => ({ purpose, method, amount, status });
const app = (o: Partial<DashApp>): DashApp => ({ seatId: 1, status: "SUBMITTED", gender: "MALE", day: "2026-11-10", upazila: 475, fee: "200.00", confirmed: false, payments: [], ...o });
const apps: DashApp[] = [
  app({}), // owes 200
  app({ status: "PAID", payments: [pay("APPLICATION", "SSLCOMMERZ", "200.00")], gender: "FEMALE" }),
  app({ status: "SELECTED", payments: [pay("APPLICATION", "CASH", "200.00"), pay("ADMISSION", "BKASH_PGW", "3500.00")], confirmed: true, day: "2026-11-12" }),
  app({ status: "ADMITTED", payments: [pay("APPLICATION", "BKASH", "200.00")], upazila: 476, gender: "FEMALE" }),
  app({ status: "REJECTED", payments: [pay("APPLICATION", "SSLCOMMERZ", "200.00", "FAILED")], upazila: null, day: "2026-11-12" }),
  app({ status: "WAITING", fee: "0.00", day: "2026-11-13" }),
];

describe("the admission dashboard (T10.1)", () => {
  it("the funnel", () => {
    expect(funnel(apps)).toEqual({ applied: 6, feePaid: 3, accepted: 4, chosen: 2, confirmed: 2, admitted: 1 });
  });

  it("every day of the window, quiet days too", () => {
    expect(daily(apps.map((a) => a.day), "2026-11-10", "2026-11-14")).toEqual([
      { day: "2026-11-10", n: 3 }, { day: "2026-11-11", n: 0 }, { day: "2026-11-12", n: 2 }, { day: "2026-11-13", n: 1 }, { day: "2026-11-14", n: 0 },
    ]);
    expect(daily([], "2026-11-14", "2026-11-10")).toEqual([]);
    expect(daily([], "2026-01-01", "2026-12-31")).toHaveLength(120);
  });

  it("money: online, cash, owed; the admission fee apart", () => {
    expect(money(apps)).toEqual({ online: "400.00", cash: "200.00", due: "200.00", dueCount: 1, admissionOnline: "3500.00", admissionCount: 1 });
  });

  it("boys and girls; the upazilas, most first", () => {
    const p = people(apps, 1);
    expect(p.gender).toEqual({ MALE: 4, FEMALE: 2, OTHER: 0 });
    expect([p.areas, p.others, p.unknown]).toEqual([[{ upazila: 475, n: 4 }], 1, 1]);
  });
});
