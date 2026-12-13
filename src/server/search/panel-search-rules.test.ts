// npm test — the panel search's rules: who searches what, a student's actions, pages by name.
import { describe, expect, it } from "vitest";
import { pageMatches, panelKinds, studentActions } from "./panel-search-rules";

describe("panel search rules", () => {
  it("each role searches only what its pages show", () => {
    expect(panelKinds(["ADMIN"])).toEqual(["page", "student", "guardian", "staff", "receipt"]);
    expect(panelKinds(["OFFICE_STAFF"])).toEqual(["page", "student", "guardian"]);
    expect(panelKinds(["ACCOUNTANT"])).toEqual(["page", "student", "receipt"]); // no guardians' list, no staff
    expect(panelKinds(["TEACHER"])).toEqual(["page", "student"]); // own classes: checked in the query
  });

  it("a student's row: take fees and the ID card only for those allowed", () => {
    expect(studentActions(["ADMIN"], { id: 7, enrollmentId: 70 }).map((a) => a.href)).toEqual(["/admin/fees/collect?e=70", "/api/pdf/id-cards?studentId=7"]);
    expect(studentActions(["ACCOUNTANT"], { id: 7, enrollmentId: 70 }).map((a) => a.key)).toEqual(["collect"]);
    expect(studentActions(["TEACHER"], { id: 7, enrollmentId: 70 })).toEqual([]);
  });

  it("a page by any of its names, every word", () => {
    expect(pageMatches(["লেট ফি", "late fee"], ["লেট"])).toBe(true);
    expect(pageMatches(["লেট ফি", "late fee"], ["Late", "fee"])).toBe(true);
    expect(pageMatches(["লেট ফি", "late fee"], ["লেট", "রসিদ"])).toBe(false);
  });
});
