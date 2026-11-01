import { describe, expect, it } from "vitest";
import { changedFields, plain } from "./audit-diff";

describe("changedFields", () => {
  it("keeps only what changed, with old and new", () => {
    expect(changedFields({ roll: 5, nameEn: "Rahim", section: "A" }, { roll: 7, nameEn: "Rahim", section: "B" })).toEqual({
      before: { roll: 5, section: "A" },
      after: { roll: 7, section: "B" },
    });
  });

  it("nothing changed → null", () => {
    expect(changedFields({ roll: 5, electives: ["126", "138"] }, { roll: 5, electives: ["126", "138"] })).toBeNull();
  });

  it("empty text, undefined and null are the same 'nothing'", () => {
    expect(changedFields({ previousSchool: null, bloodGroup: undefined }, { previousSchool: "", bloodGroup: null })).toBeNull();
    expect(changedFields({ previousSchool: null }, { previousSchool: "মিরপুর স্কুল" })).toEqual({ before: { previousSchool: null }, after: { previousSchool: "মিরপুর স্কুল" } });
  });

  it("dates compare by day; lists by content and order", () => {
    expect(changedFields({ dateOfBirth: new Date("2014-03-15T00:00:00Z") }, { dateOfBirth: "2014-03-15" })).toBeNull();
    expect(changedFields({ electives: ["126"] }, { electives: ["126", "138"] })).toEqual({ before: { electives: ["126"] }, after: { electives: ["126", "138"] } });
  });

  it("a key only on one side counts as a change from/to nothing", () => {
    expect(changedFields({}, { fourth: "126" })).toEqual({ before: { fourth: null }, after: { fourth: "126" } });
  });
});

describe("plain", () => {
  it("turns values into what JSON can keep", () => {
    expect(plain(new Date("2026-01-05T00:00:00Z"))).toBe("2026-01-05");
    expect(plain({ toString: () => "450.00" })).toBe("450.00"); // e.g. Prisma Decimal
    expect(plain([1, "", null])).toEqual([1, null, null]);
  });
});
