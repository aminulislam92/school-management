// npm test — the demo reset's plan (T22.5): every table of a school decided once; nothing kept
// needs something wiped; an order that deletes each row before the row it points at.
import { describe, expect, it } from "vitest";
import { keptNeedingWiped, relations, RESET_KEEP, RESET_WIPE, selfLinks, unplanned, wipeOrder } from "./reset-plan";

describe("the demo reset's plan (T22.5)", () => {
  it("every school table in exactly one list (a new table: decide keep or wipe in reset-plan.ts)", () => {
    expect(unplanned()).toEqual([]);
  });

  it("a kept table never has to point at a wiped row", () => {
    expect(keptNeedingWiped()).toEqual([]);
  });

  it("the order: every table before the tables it points at; all of them once", () => {
    const order = wipeOrder();
    expect([...order].sort()).toEqual([...RESET_WIPE].sort());
    for (const r of relations().filter((x) => x.from !== x.to && RESET_WIPE.includes(x.from) && RESET_WIPE.includes(x.to))) {
      expect(order.indexOf(r.from), `${r.from} → ${r.to}`).toBeLessThan(order.indexOf(r.to));
    }
    expect(order.indexOf("Mark")).toBeLessThan(order.indexOf("Exam"));
    expect(order.indexOf("Enrollment")).toBeLessThan(order.indexOf("Student"));
  });

  it("the school's structure stays; a card pointing at a card is cleared first", () => {
    for (const m of ["Section", "Subject", "Staff", "SchoolSetting", "Subscription"] as const) expect(RESET_KEEP).toContain(m);
    expect(selfLinks().map((s) => s.model)).toContain("LibraryCard");
  });
});
