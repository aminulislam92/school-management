import { describe, expect, it } from "vitest";
import { defaultSession, sessionTypesFor } from "./session-schema";

describe("sessions by the school's levels", () => {
  it("school sessions for Play–10, college sessions for 11–12", () => {
    expect(sessionTypesFor(["PRIMARY"])).toEqual(["SCHOOL"]);
    expect(sessionTypesFor(["SECONDARY", "HIGHER_SECONDARY"])).toEqual(["SCHOOL", "COLLEGE"]);
    expect(sessionTypesFor(["HIGHER_SECONDARY"])).toEqual(["COLLEGE"]);
    expect(sessionTypesFor([])).toEqual([]);
  });
  it("the first session: this year; the college year running now (July–June)", () => {
    expect(defaultSession("SCHOOL", new Date(2026, 10, 7))).toEqual({ name: "2026", startDate: "2026-01-01", endDate: "2026-12-31" });
    expect(defaultSession("COLLEGE", new Date(2026, 10, 7))).toEqual({ name: "2026-27", startDate: "2026-07-01", endDate: "2027-06-30" });
    expect(defaultSession("COLLEGE", new Date(2026, 2, 1))).toEqual({ name: "2025-26", startDate: "2025-07-01", endDate: "2026-06-30" });
  });
});
