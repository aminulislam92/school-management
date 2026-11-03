import { describe, expect, it } from "vitest";
import { allocatePayment, formatReceiptNo, invoiceDue, invoiceStatus, receiptCounterKey, waivableLateFee, type DueInvoice } from "./payments";

const L = (type: string, amount: string) => ({ type, amount });

describe("what is owed on an invoice", () => {
  it("fee minus discount, plus late fee minus waiver; payments cover late fee first", () => {
    const lines = [L("FEE", "500.00"), L("DISCOUNT", "-100.00"), L("LATE_FEE", "50.00")];
    expect(invoiceDue(lines, "0.00")).toEqual({ lateDue: "50.00", feeDue: "400.00", due: "450.00" });
    expect(invoiceDue(lines, "30.00")).toEqual({ lateDue: "20.00", feeDue: "400.00", due: "420.00" });
    expect(invoiceDue(lines, "150.00")).toEqual({ lateDue: "0.00", feeDue: "300.00", due: "300.00" });
    expect(invoiceDue(lines, "450.00")).toEqual({ lateDue: "0.00", feeDue: "0.00", due: "0.00" });
    expect(invoiceDue([...lines, L("LATE_FEE_WAIVER", "-50.00")], "0.00")).toEqual({ lateDue: "0.00", feeDue: "400.00", due: "400.00" });
  });

  it("waivable late fee: what is charged less earlier waivers, never more than is still owed", () => {
    const lines = [L("FEE", "500.00"), L("LATE_FEE", "50.00")];
    expect(waivableLateFee(lines, "0.00")).toBe("50.00");
    expect(waivableLateFee(lines, "520.00")).toBe("30.00"); // only 30 still owed
    expect(waivableLateFee(lines, "550.00")).toBe("0.00"); // all paid: no refund
    expect(waivableLateFee([...lines, L("LATE_FEE_WAIVER", "-20.00")], "0.00")).toBe("30.00");
    expect(waivableLateFee([L("FEE", "500.00")], "0.00")).toBe("0.00");
  });

  it("status: unpaid, partial, paid; a ৳0 invoice (full free) is paid", () => {
    expect([invoiceStatus("500.00", "0.00"), invoiceStatus("500.00", "0.01"), invoiceStatus("500.00", "500.00"), invoiceStatus("0.00", "0.00")]).toEqual(["UNPAID", "PARTIAL", "PAID", "PAID"]);
  });
});

describe("splitting a payment", () => {
  const jan: DueInvoice = { id: 1, dueDate: "2026-01-10", lateDue: "50.00", feeDue: "500.00" };
  const feb: DueInvoice = { id: 2, dueDate: "2026-02-10", lateDue: "20.00", feeDue: "500.00" };
  const mar: DueInvoice = { id: 3, dueDate: "2026-03-10", lateDue: "0.00", feeDue: "500.00" };

  it("pays everything chosen in full", () => {
    expect(allocatePayment([mar, jan, feb], "1570.00")).toEqual({
      ok: true,
      allocations: [
        { invoiceId: 1, amount: "550.00", late: "50.00", fee: "500.00" },
        { invoiceId: 2, amount: "520.00", late: "20.00", fee: "500.00" },
        { invoiceId: 3, amount: "500.00", late: "0.00", fee: "500.00" },
      ],
    });
  });

  it("a part payment: all late fees first, then the oldest month", () => {
    expect(allocatePayment([jan, feb, mar], "600.00")).toEqual({
      ok: true,
      allocations: [
        { invoiceId: 1, amount: "550.00", late: "50.00", fee: "500.00" },
        { invoiceId: 2, amount: "50.00", late: "20.00", fee: "30.00" },
      ],
    });
    expect(allocatePayment([jan, feb], "60.00")).toEqual({
      ok: true,
      allocations: [
        { invoiceId: 1, amount: "50.00", late: "50.00", fee: "0.00" },
        { invoiceId: 2, amount: "10.00", late: "10.00", fee: "0.00" },
      ],
    });
  });

  it("paisa stay exact", () => {
    const r = allocatePayment([{ id: 9, dueDate: "2026-01-10", lateDue: "0.10", feeDue: "0.20" }], "0.30");
    expect(r.ok && r.allocations[0]).toEqual({ invoiceId: 9, amount: "0.30", late: "0.10", fee: "0.20" });
  });

  it("refuses zero, more than due, and nothing due", () => {
    expect(allocatePayment([jan], "0.00")).toEqual({ ok: false, error: "amount" });
    expect(allocatePayment([jan], "550.01")).toEqual({ ok: false, error: "tooMuch", due: "550.00" });
    expect(allocatePayment([{ ...jan, lateDue: "0.00", feeDue: "0.00" }], "10.00")).toEqual({ ok: false, error: "nothingDue" });
    expect(allocatePayment([], "10.00")).toEqual({ ok: false, error: "nothingDue" });
  });
});

describe("receipt numbers", () => {
  it("per school per year, five digits", () => {
    expect([receiptCounterKey(2026), formatReceiptNo(2026, 7), formatReceiptNo(2026, 123456)]).toEqual(["receipt:2026", "R-2026-00007", "R-2026-123456"]);
  });
});
