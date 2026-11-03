import { describe, expect, it } from "vitest";
import {
  billableMonths, discountOff, feeAmountFor, fromPaisa, invoiceKey, invoiceLines, invoiceTitle, monthDueDate, pickDiscount, planInvoices, toPaisa,
  type BillEnrollment, type Discount, type FeeAmount,
} from "./fees";

const pct = (value: string, feeTypeId: number | null = null, id = 1): Discount => ({ id, feeTypeId, type: "PERCENT", value, reason: "r" });
const fixed = (value: string, feeTypeId: number | null = null, id = 2): Discount => ({ id, feeTypeId, type: "FIXED", value, reason: "r" });

describe("money in paisa", () => {
  it("goes there and back without float errors", () => {
    expect([toPaisa("1500.50"), toPaisa("0.05"), toPaisa("-50.00"), toPaisa("7")]).toEqual([150050, 5, -5000, 700]);
    expect([fromPaisa(150050), fromPaisa(5), fromPaisa(-5000), fromPaisa(0)]).toEqual(["1500.50", "0.05", "-50.00", "0.00"]);
    expect(fromPaisa(toPaisa("0.10") + toPaisa("0.20"))).toBe("0.30"); // not 0.30000000000000004
  });
});

describe("amount for a class", () => {
  const amounts: FeeAmount[] = [
    { classId: 9, groupId: null, feeTypeId: 3, amount: "500.00" },
    { classId: 12, groupId: null, feeTypeId: 3, amount: "700.00" },
    { classId: 12, groupId: 1, feeTypeId: 3, amount: "800.00" }, // Science pays more
  ];
  it("uses the group's own amount, else the 'all groups' one, else none", () => {
    expect(feeAmountFor(amounts, { classId: 9, groupId: null }, 3)).toBe("500.00");
    expect(feeAmountFor(amounts, { classId: 12, groupId: 1 }, 3)).toBe("800.00");
    expect(feeAmountFor(amounts, { classId: 12, groupId: 2 }, 3)).toBe("700.00"); // Humanities: all groups
    expect(feeAmountFor(amounts, { classId: 12, groupId: null }, 3)).toBe("700.00");
    expect(feeAmountFor(amounts, { classId: 10, groupId: null }, 3)).toBeNull();
    expect(feeAmountFor(amounts, { classId: 9, groupId: null }, 1)).toBeNull();
  });
});

describe("discounts", () => {
  it("one for this fee wins over one for all fees", () => {
    expect(pickDiscount([pct("50"), fixed("200", 3)], 3)?.id).toBe(2);
    expect(pickDiscount([pct("50"), fixed("200", 3)], 4)?.id).toBe(1);
    expect(pickDiscount([fixed("200", 3)], 4)).toBeNull();
  });

  it("percent rounds to the paisa (half up); fixed never goes above the fee", () => {
    expect(discountOff("500.00", pct("50"))).toBe("250.00");
    expect(discountOff("333.33", pct("50"))).toBe("166.67"); // 166.665 → 166.67
    expect(discountOff("100.00", pct("12.5"))).toBe("12.50");
    expect(discountOff("500.00", pct("100"))).toBe("500.00"); // full free
    expect(discountOff("500.00", fixed("200"))).toBe("200.00");
    expect(discountOff("150.00", fixed("200"))).toBe("150.00"); // not more than the fee
  });

  it("lines: the fee and a negative discount line; the total is never below zero", () => {
    expect(invoiceLines("500.00", "মাসিক বেতন - জানুয়ারি ২০২৬", pct("50"))).toEqual({
      lines: [
        { type: "FEE", description: "মাসিক বেতন - জানুয়ারি ২০২৬", amount: "500.00" },
        { type: "DISCOUNT", description: "ছাড় 50%: r", amount: "-250.00" },
      ],
      total: "250.00",
      discountId: 1,
    });
    expect(invoiceLines("150.00", "x", fixed("200")).total).toBe("0.00");
    expect(invoiceLines("500.00", "x", null)).toEqual({ lines: [{ type: "FEE", description: "x", amount: "500.00" }], total: "500.00", discountId: null });
    expect(invoiceLines("0.00", "x", pct("50")).lines).toHaveLength(1); // nothing to take off: no discount line
  });
});

describe("months and titles", () => {
  const year = { start: "2026-01-01", end: "2026-12-31" };
  it("January to the month asked for; from the admission month for a mid-year admission", () => {
    expect(billableMonths(year, "2026-01-01", "2026-03")).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(billableMonths(year, "2026-05-20", "2026-07")).toEqual(["2026-05", "2026-06", "2026-07"]);
    expect(billableMonths(year, "2025-11-01", "2026-02")).toEqual(["2026-01", "2026-02"]); // admitted before the session: from its start
    expect(billableMonths(year, "2026-01-01", "2027-03")).toHaveLength(12); // not past the session end
    expect(billableMonths(year, "2026-08-01", "2026-07")).toEqual([]); // not joined yet
  });

  it("a college session runs over two years (July–June)", () => {
    const m = billableMonths({ start: "2026-07-01", end: "2027-06-30" }, "2026-07-01", "2027-12");
    expect([m.length, m[0], m.at(-1), m[6]]).toEqual([12, "2026-07", "2027-06", "2027-01"]);
  });

  it("due dates and titles", () => {
    expect([monthDueDate("2026-01"), monthDueDate("2026-02", 31), monthDueDate("2028-02", 30), monthDueDate("2026-04", 0)]).toEqual(["2026-01-10", "2026-02-28", "2028-02-29", "2026-04-01"]);
    expect(invoiceTitle("মাসিক বেতন", { ym: "2026-01" })).toBe("মাসিক বেতন - জানুয়ারি ২০২৬");
    expect(invoiceTitle("ভর্তি ফি", { session: "2026-27" })).toBe("ভর্তি ফি - ২০২৬-২৭");
    expect(invoiceTitle("পরীক্ষা ফি", { session: "2026", exam: "অর্ধবার্ষিক পরীক্ষা" })).toBe("পরীক্ষা ফি - অর্ধবার্ষিক পরীক্ষা");
  });
});

describe("planning a batch", () => {
  const session = { name: "2026", start: "2026-01-01", end: "2026-12-31" };
  const tuition = { id: 3, nameBn: "মাসিক বেতন", frequency: "MONTHLY" as const };
  const admission = { id: 1, nameBn: "ভর্তি ফি", frequency: "ONE_TIME" as const };
  const exam = { id: 4, nameBn: "পরীক্ষা ফি", frequency: "EXAM" as const };
  const amounts: FeeAmount[] = [
    { classId: 9, groupId: null, feeTypeId: 3, amount: "500.00" },
    { classId: 9, groupId: null, feeTypeId: 1, amount: "2000.00" },
    { classId: 9, groupId: null, feeTypeId: 4, amount: "300.00" },
  ];
  const e = (enrollmentId: number, over: Partial<BillEnrollment> = {}): BillEnrollment => ({ enrollmentId, classId: 9, groupId: null, joinedOn: "2026-01-05", discounts: [], ...over });

  it("monthly: each student's months, with their discount; a class without an amount is skipped", () => {
    const r = planInvoices({
      session, feeType: tuition, period: { kind: "MONTHLY", upTo: "2026-02" }, amounts, existing: new Set(),
      enrollments: [e(1), e(2, { discounts: [pct("50")] }), e(3, { joinedOn: "2026-02-15" }), e(4, { classId: 10 })],
    });
    expect(r.invoices.map((i) => `${i.enrollmentId}:${i.periodMonth}:${i.total}:${i.dueDate}`)).toEqual([
      "1:1:500.00:2026-01-10", "1:2:500.00:2026-02-10",
      "2:1:250.00:2026-01-10", "2:2:250.00:2026-02-10",
      "3:2:500.00:2026-02-10",
    ]);
    expect(r.invoices[0].title).toBe("মাসিক বেতন - জানুয়ারি ২০২৬");
    expect(r.skipped).toEqual([{ enrollmentId: 4, reason: "noAmount" }]);
  });

  it("never twice: months already billed are left out (running the job again adds nothing)", () => {
    const first = planInvoices({ session, feeType: tuition, period: { kind: "MONTHLY", upTo: "2026-02" }, amounts, existing: new Set(), enrollments: [e(1)] });
    const existing = new Set(first.invoices.map(invoiceKey));
    const again = planInvoices({ session, feeType: tuition, period: { kind: "MONTHLY", upTo: "2026-03" }, amounts, existing, enrollments: [e(1)] });
    expect([again.invoices.map((i) => i.periodMonth), again.already]).toEqual([[3], 2]);
  });

  it("one-time: once per enrollment; exam: once per exam", () => {
    const one = planInvoices({ session, feeType: admission, period: { kind: "ONE_TIME", dueDate: "2026-01-15" }, amounts, existing: new Set(), enrollments: [e(1), e(2, { discounts: [fixed("500", 1)] })] });
    expect(one.invoices.map((i) => `${i.enrollmentId}:${i.periodYear}:${i.total}:${i.title}`)).toEqual(["1:null:2000.00:ভর্তি ফি - ২০২৬", "2:null:1500.00:ভর্তি ফি - ২০২৬"]);
    expect(planInvoices({ session, feeType: admission, period: { kind: "ONE_TIME", dueDate: "2026-01-15" }, amounts, existing: new Set(one.invoices.map(invoiceKey)), enrollments: [e(1)] }).invoices).toEqual([]);

    const half = planInvoices({ session, feeType: exam, period: { kind: "EXAM", examId: 7, examName: "অর্ধবার্ষিক", dueDate: "2026-06-01" }, amounts, existing: new Set(), enrollments: [e(1)] });
    const final = planInvoices({ session, feeType: exam, period: { kind: "EXAM", examId: 8, examName: "বার্ষিক", dueDate: "2026-11-01" }, amounts, existing: new Set(half.invoices.map(invoiceKey)), enrollments: [e(1)] });
    expect([half.invoices[0].examId, final.invoices[0].examId, final.invoices[0].title]).toEqual([7, 8, "পরীক্ষা ফি - বার্ষিক"]);
  });

  it("a period that doesn't match the fee type's frequency bills nobody", () => {
    const r = planInvoices({ session, feeType: tuition, period: { kind: "ONE_TIME", dueDate: "2026-01-15" }, amounts, existing: new Set(), enrollments: [e(1)] });
    expect([r.invoices, r.skipped]).toEqual([[], [{ enrollmentId: 1, reason: "frequency" }]]);
  });
});
