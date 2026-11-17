import { describe, expect, it } from "vitest";
import { sessionFitsSite } from "./session-site";

const school = (id: number, status = "ACTIVE") => ({ kind: "school" as const, school: { id, status } });

describe("a login cookie on the site being visited (T7.3)", () => {
  it("a school's cookie works only on that school's site", () => {
    expect(sessionFitsSite(7, school(7))).toBe(true);
    expect(sessionFitsSite(7, school(8))).toBe(false); // carried to another school's subdomain
    expect(sessionFitsSite(7, { kind: "root" })).toBe(false); // on the main site
  });
  it("the super admin's cookie (no school) works only on the main site", () => {
    expect(sessionFitsSite(null, { kind: "root" })).toBe(true);
    expect(sessionFitsSite(null, school(7))).toBe(false);
  });
  it("a suspended or closed school, or an unknown address, logs nobody in", () => {
    expect(sessionFitsSite(7, school(7, "SUSPENDED"))).toBe(false);
    expect(sessionFitsSite(7, school(7, "CLOSED"))).toBe(false);
    expect(sessionFitsSite(7, { kind: "school", school: null })).toBe(false);
  });
});
