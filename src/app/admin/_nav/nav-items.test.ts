import type { Role } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { activeHref } from "@/components/shell/nav-types";
import { NAV, navFor } from "./nav-items";

const keys = (roles: Role[]) => navFor(roles).flatMap((g) => g.items.map((i) => i.key));

describe("navFor", () => {
  it("admin sees every item", () => {
    expect(keys(["ADMIN"])).toHaveLength(NAV.flatMap((g) => g.items).length);
  });

  it("accountant sees fees and finance, not marks or settings", () => {
    expect(keys(["ACCOUNTANT"])).toEqual([
      "dashboard",
      "manual",
      "students",
      "leave",
      "collectFees",
      "reports",
      "financeAccounts",
      "financeBudget",
      "financeBooks",
      "financeReports",
      "financeIncome",
      "expenses",
    ]);
  });

  it("teacher sees students, attendance, their own leave, marks, class plans, homework and the reports page only", () => {
    expect(keys(["TEACHER"])).toEqual(["dashboard", "manual", "students", "attendance", "leave", "marks", "lessonPlans", "homework", "reports"]);
  });

  it("a librarian sees the dashboard, their own leave and the library — no students (T16.0)", () => {
    expect(keys(["LIBRARIAN"])).toEqual(["dashboard", "manual", "leave", "library"]);
    expect(keys(["OFFICE_STAFF", "LIBRARIAN"])).toContain("students");
    expect(keys(["OFFICE_STAFF", "LIBRARIAN"])).toContain("library");
  });

  it("class teacher also sees results", () => {
    expect(keys(["TEACHER", "CLASS_TEACHER"])).toContain("results");
  });

  it("office staff sees students but no money or settings", () => {
    const k = keys(["OFFICE_STAFF"]);
    expect(k).toContain("students");
    expect(k).not.toContain("collectFees");
    expect(k).not.toContain("settings");
    expect(k).toContain("transport"); // T17.1
    expect(k).toContain("files"); // T18.3: their own kinds of files only
  });

  it("drops groups that end up empty", () => {
    expect(navFor(["TEACHER"]).map((g) => g.key)).toEqual(["main", "daily", "records"]);
    expect(navFor(["GUARDIAN"]).map((g) => g.key)).toEqual(["main"]);
  });

  it("hrefs are unique and all start with /admin", () => {
    const hrefs = NAV.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs.every((h) => h.startsWith("/admin"))).toBe(true);
  });
});

describe("activeHref", () => {
  const hrefs = ["/admin", "/admin/fees/collect", "/admin/fees/reports", "/admin/students"];

  it.each([
    ["/admin", "/admin"],
    ["/admin/students", "/admin/students"],
    ["/admin/students/42/edit", "/admin/students"],
    ["/admin/fees/collect", "/admin/fees/collect"],
    ["/admin/studentsx", "/admin"],
    ["/portal", null],
  ])("%s → %s", (path, expected) => {
    expect(activeHref(path, hrefs)).toBe(expected);
  });

  it("pages listed under an item's `also` light up that item", () => {
    const items = [{ href: "/admin" }, { href: "/admin/fees/collect", also: ["/admin/fees/payments"] }, { href: "/admin/fees/types", also: ["/admin/fees/discounts"] }];
    expect(activeHref("/admin/fees/payments/12", items)).toBe("/admin/fees/collect");
    expect(activeHref("/admin/fees/discounts", items)).toBe("/admin/fees/types");
    expect(activeHref("/admin/fees/paymentsx", items)).toBe("/admin");
  });
});
