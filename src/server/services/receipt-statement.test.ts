import { describe, expect, it } from "vitest";
import { statementItems } from "./receipt-statement";

const tuition = { nameBn: "মাসিক বেতন", nameEn: "Monthly Tuition" };
const exam = { nameBn: "পরীক্ষা ফি", nameEn: "Exam Fee" };
const month = (m: number, lines: { type: "FEE" | "DISCOUNT" | "LATE_FEE" | "LATE_FEE_WAIVER"; amount: string; description?: string }[], year = 2026) => ({
  periodYear: year, periodMonth: m, feeTypeId: 1, feeType: tuition,
  lines: lines.map((l) => ({ description: l.description ?? `line ${m}`, ...l })),
});

describe("receipt statement rows", () => {
  it("ten months of the same fee in a row become one row: count × amount", () => {
    const rows = statementItems(Array.from({ length: 10 }, (_, i) => month(i + 1, [{ type: "FEE", amount: "800.00" }])));
    expect(rows).toEqual([
      { kind: "monthly", type: "FEE", feeType: tuition, title: "", from: { year: 2026, month: 1 }, to: { year: 2026, month: 10 }, count: 10, each: "800.00", amount: "8000.00" },
    ]);
  });

  it("late fees of different amounts come together as a sum; a discount keeps its words; a gap starts a new row", () => {
    const rows = statementItems([
      month(1, [{ type: "FEE", amount: "800.00" }, { type: "DISCOUNT", amount: "-80.00", description: "ছাড় 10%: ভাই-বোন" }, { type: "LATE_FEE", amount: "50.00" }]),
      month(2, [{ type: "FEE", amount: "800.00" }, { type: "DISCOUNT", amount: "-80.00", description: "ছাড় 10%: ভাই-বোন" }, { type: "LATE_FEE", amount: "20.00" }]),
      month(4, [{ type: "FEE", amount: "800.00" }]),
    ]);
    expect(rows.map((r) => (r.kind === "monthly" ? [r.type, r.title, r.count, r.each, r.amount, r.from.month, r.to.month] : r))).toEqual([
      ["FEE", "", 2, "800.00", "1600.00", 1, 2],
      ["DISCOUNT", "ছাড় 10%: ভাই-বোন", 2, "-80.00", "-160.00", 1, 2],
      ["LATE_FEE", "", 2, null, "70.00", 1, 2],
      ["FEE", "", 1, null, "800.00", 4, 4], // April after a gap
    ]);
  });

  it("December to January runs on across the year; a fee that isn't monthly stays as it is", () => {
    const rows = statementItems([
      { periodYear: null, periodMonth: null, feeTypeId: 2, feeType: exam, lines: [{ type: "FEE", description: "অর্ধবার্ষিক পরীক্ষা ফি", amount: "300.00" }] },
      month(12, [{ type: "FEE", amount: "800.00" }], 2025),
      month(1, [{ type: "FEE", amount: "800.00" }]),
    ]);
    expect(rows).toEqual([
      { kind: "single", type: "FEE", title: "অর্ধবার্ষিক পরীক্ষা ফি", amount: "300.00" },
      { kind: "monthly", type: "FEE", feeType: tuition, title: "", from: { year: 2025, month: 12 }, to: { year: 2026, month: 1 }, count: 2, each: "800.00", amount: "1600.00" },
    ]);
  });
});
