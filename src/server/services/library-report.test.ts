import { describe, expect, it } from "vitest";
import { cardPasses, libraryReportQuery, parseLibraryReport, parseScope } from "./library-report";

describe("library reports (T16.7)", () => {
  const today = "2026-12-01";
  it("the default: books out; most read: this year; from and to swapped when reversed", () => {
    expect(parseLibraryReport({}, today)).toEqual({ kind: "out", scope: { all: true }, cards: "all", from: "2026-01-01", to: today });
    expect(parseLibraryReport({ kind: "popular", from: "2026-10-01", to: "2026-03-01" }, today)).toMatchObject({ kind: "popular", from: "2026-03-01", to: "2026-10-01" });
    expect(parseLibraryReport({ kind: "nonsense", cards: "x", from: "2026-13-01" }, today)).toMatchObject({ kind: "out", cards: "all", from: "2026-01-01" });
  });
  it("scopes", () => {
    expect([parseScope("section:12"), parseScope("class:3"), parseScope("staff"), parseScope("section:x"), parseScope("")]).toEqual([{ sectionId: 12 }, { classId: 3 }, { staff: true }, { all: true }, { all: true }]);
  });
  it("the link carries only what the report uses", () => {
    expect(libraryReportQuery(parseLibraryReport({ kind: "cards", scope: "class:3", cards: "none" }, today))).toBe("kind=cards&scope=class%3A3&cards=none");
    expect(libraryReportQuery(parseLibraryReport({ kind: "late", scope: "staff" }, today))).toBe("kind=late");
  });
  it("the card filter: has = working, expired, none = no working or expired card", () => {
    const states = ["ACTIVE", "EXPIRED", "LOST", "REPLACED", "CANCELLED", null];
    expect(states.filter((s) => cardPasses("has", s))).toEqual(["ACTIVE"]);
    expect(states.filter((s) => cardPasses("expired", s))).toEqual(["EXPIRED"]);
    expect(states.filter((s) => cardPasses("none", s))).toEqual(["LOST", "REPLACED", "CANCELLED", null]);
    expect(states.filter((s) => cardPasses("all", s))).toHaveLength(6);
  });
});
