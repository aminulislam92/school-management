import { describe, expect, it } from "vitest";
import { planTransportInvoices, plannedTotal, type Ride, rideFee, rideMonths } from "./transport-fee";

const session = { start: "2026-01-01", end: "2026-12-31" };
const ride = (o: Partial<Ride> = {}): Ride => ({ assignmentId: 1, enrollmentId: 10, startedOn: "2026-03-15", endedOn: null, routeFee: "800.00", stopFee: null, route: "মিরপুর", stop: "কাজীপাড়া", ...o });
const plan = (rides: Ride[], o: Partial<Parameters<typeof planTransportInvoices>[0]> = {}) =>
  planTransportInvoices({ session, feeType: { id: 9, nameBn: "যাতায়াত ফি" }, upTo: "2026-05", rides, discounts: new Map(), existing: new Set(), ...o });

describe("transport fee (T17.3)", () => {
  it("the stop's fee wins over the route's; none set → none", () => {
    expect([rideFee({ routeFee: "800.00", stopFee: "1000.00" }), rideFee({ routeFee: "800.00", stopFee: null }), rideFee({ routeFee: null, stopFee: null })]).toEqual(["1000.00", "800.00", null]);
  });

  it("months: from the start month to the end month (ended in March: March billed, April not), inside the session, up to the month asked", () => {
    expect(rideMonths({ startedOn: "2026-03-15", endedOn: null }, session, "2026-05")).toEqual(["2026-03", "2026-04", "2026-05"]);
    expect(rideMonths({ startedOn: "2026-03-15", endedOn: "2026-04-02" }, session, "2026-06")).toEqual(["2026-03", "2026-04"]);
    expect(rideMonths({ startedOn: "2025-12-01", endedOn: null }, session, "2026-02")).toEqual(["2026-01", "2026-02"]);
    expect(rideMonths({ startedOn: "2026-06-01", endedOn: null }, session, "2026-05")).toEqual([]);
  });

  it("one invoice a month, titled by the month, the line saying the route and stop; never twice", () => {
    const r = plan([ride()]);
    expect(r.invoices.map((i) => [i.periodMonth, i.title, i.total, i.dueDate])).toEqual([
      [3, "যাতায়াত ফি - মার্চ ২০২৬", "800.00", "2026-03-10"], [4, "যাতায়াত ফি - এপ্রিল ২০২৬", "800.00", "2026-04-10"], [5, "যাতায়াত ফি - মে ২০২৬", "800.00", "2026-05-10"],
    ]);
    expect(r.invoices[0].lines).toEqual([{ type: "FEE", description: "যাতায়াত ফি - মার্চ ২০২৬ (মিরপুর, কাজীপাড়া)", amount: "800.00" }]);
    expect(plannedTotal(r.invoices)).toBe("2400.00");
    const again = plan([ride()], { existing: new Set(["10:9:2026:3:-", "10:9:2026:4:-"]) });
    expect([again.invoices.map((i) => i.periodMonth), again.already]).toEqual([[5], 2]);
  });

  it("changed route within a month: that month once, at the ride that started first; the next ride from the next month", () => {
    const r = plan([ride({ assignmentId: 2, startedOn: "2026-04-20", routeFee: "1200.00", route: "উত্তরা" }), ride({ endedOn: "2026-04-19" })]);
    expect(r.invoices.map((i) => [i.periodMonth, i.total])).toEqual([[3, "800.00"], [4, "800.00"], [5, "1200.00"]]);
  });

  it("no fee set: counted, not billed; the student's discount for this fee (or all fees); the due day of the late-fee rule", () => {
    expect(plan([ride({ routeFee: null })])).toMatchObject({ invoices: [], noFee: 1 });
    const r = plan([ride({ startedOn: "2026-05-01" })], { dueDay: 15, discounts: new Map([[10, [{ id: 3, feeTypeId: 9, type: "PERCENT" as const, value: "50.00", reason: "ভাইবোন" }]]]) });
    expect(r.invoices.map((i) => [i.total, i.dueDate, i.discountId])).toEqual([["400.00", "2026-05-15", 3]]);
  });
});
