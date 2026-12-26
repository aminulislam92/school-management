import { describe, expect, it } from "vitest";
import { canAskAgain, searchState } from "./search-state";

const d = new Date("2026-12-20T00:00:00Z");
describe("searchState", () => {
  it("says where a site stands", () => {
    expect(searchState(null)).toBe("notSubmitted");
    expect(searchState({ submittedAt: d, homeVerdict: null, lastError: null })).toBe("submitted");
    expect(searchState({ submittedAt: d, homeVerdict: "NEUTRAL", lastError: null })).toBe("submitted");
    expect(searchState({ submittedAt: d, homeVerdict: "PASS", lastError: "quota" })).toBe("onGoogle");
    expect(searchState({ submittedAt: null, homeVerdict: null, lastError: "notVerified" })).toBe("notVerified");
    expect(searchState({ submittedAt: null, homeVerdict: null, lastError: "notOwner" })).toBe("error");
    expect(searchState({ submittedAt: d, homeVerdict: null, lastError: "network" })).toBe("error");
  });
  it("lets a school ask again once a day", () => {
    expect(canAskAgain(null, d)).toBe(true);
    expect(canAskAgain(new Date(d.getTime() - 23 * 3600_000), d)).toBe(false);
    expect(canAskAgain(new Date(d.getTime() - 24 * 3600_000), d)).toBe(true);
  });
});
