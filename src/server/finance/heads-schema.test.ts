// npm test — income and expense heads (T21.1): the default list and the form.
import { describe, expect, it } from "vitest";
import { DEFAULT_HEADS, headName, parseHeadForm } from "./heads-schema";

describe("heads", () => {
  it("the default list: names unique in each kind, both languages", () => {
    for (const kind of ["INCOME", "EXPENSE"] as const) {
      const bn = DEFAULT_HEADS[kind].map((h) => h.bn);
      expect(new Set(bn).size).toBe(bn.length);
      expect(DEFAULT_HEADS[kind].every((h) => h.bn && h.en && [...h.bn].length <= 60)).toBe(true);
    }
  });
  it("the form: spaces cleaned, English optional, lengths", () => {
    expect(parseHeadForm({ nameBn: "  বিদ্যুৎ   বিল ", nameEn: "" })).toEqual({ ok: true, data: { nameBn: "বিদ্যুৎ বিল", nameEn: null } });
    expect(parseHeadForm({ nameBn: "x", nameEn: "e".repeat(61) })).toEqual({ ok: false, errors: { nameBn: "nameBn", nameEn: "nameEn" } });
  });
  it("the name for the reader", () => {
    expect([headName({ nameBn: "দান", nameEn: "Donations" }, false), headName({ nameBn: "দান", nameEn: null }, false), headName({ nameBn: "দান", nameEn: "Donations" }, true)]).toEqual(["Donations", "দান", "দান"]);
  });
});
