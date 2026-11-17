import { describe, expect, it } from "vitest";
import { describeBands, parseScaleForm, pickScale } from "./scale-schema";

const BD = { "letter:0": "A+", "min:0": "80", "point:0": "5", "letter:1": "A", "min:1": "70", "point:1": "4", "letter:2": "A-", "min:2": "60", "point:2": "3.5", "letter:3": "B", "min:3": "50", "point:3": "3", "letter:4": "C", "min:4": "40", "point:4": "2", "letter:5": "D", "min:5": "33", "point:5": "1", "letter:6": "F", "min:6": "0", "point:6": "0" };

describe("parseScaleForm", () => {
  it("builds the bands from the starting percents: no gaps, top at 100, F at the bottom", () => {
    const r = parseScaleForm({ name: "Bangladesh 5.00", level: "", ...BD });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.level).toBeNull();
    expect(r.data.bands[0]).toEqual({ letter: "A+", minPercent: 80, maxPercent: 100, point: 5, isFail: false });
    expect(r.data.bands[1].maxPercent).toBe(79.99);
    expect(r.data.bands.at(-1)).toEqual({ letter: "F", minPercent: 0, maxPercent: 32.99, point: 0, isFail: true });
    expect(r.data.bands.filter((b) => b.isFail)).toHaveLength(1);
  });

  it("takes the rows in any order and with Bangla digits", () => {
    const r = parseScaleForm({ name: "Primary", level: "PRIMARY", "letter:5": "F", "min:5": "০", "point:5": "০", "letter:2": "A", "min:2": "৫০.৫", "point:2": "৫" });
    expect(r.ok && r.data.bands.map((b) => [b.letter, b.minPercent, b.maxPercent])).toEqual([["A", 50.5, 100], ["F", 0, 50.49]]);
  });

  it("comment-only: no bands, rows ignored", () => {
    const r = parseScaleForm({ name: "Play–KG", level: "PRE_PRIMARY", commentOnly: "on", isDefault: "on", "letter:0": "??" });
    expect(r).toEqual({ ok: true, data: { name: "Play–KG", level: "PRE_PRIMARY", isDefault: true, commentOnly: true, bands: [] } });
  });

  it("refuses a bad name, level, letter, percent and point", () => {
    const r = parseScaleForm({ name: "x", level: "COLLEGE", "letter:0": "ABCD", "min:0": "101", "point:0": "5.5", "letter:1": "F", "min:1": "0", "point:1": "0" });
    expect(r.ok === false && r.errors).toEqual({ name: "name", level: "level", "letter:0": "letter", "min:0": "percent", "point:0": "point" });
  });

  it("refuses a bottom band not at 0, a percent or letter twice, points rising as percent falls, one band only", () => {
    expect(parseScaleForm({ name: "S1", "letter:0": "A", "min:0": "50", "point:0": "5", "letter:1": "F", "min:1": "10", "point:1": "0" })).toEqual({ ok: false, errors: { "min:1": "bottomZero" } });
    expect(parseScaleForm({ name: "S2", "letter:0": "A", "min:0": "50", "point:0": "5", "letter:1": "a", "min:1": "50", "point:1": "0", "letter:2": "F", "min:2": "0", "point:2": "0" })).toEqual({ ok: false, errors: { "letter:1": "letterTwice", "min:1": "percentTwice" } });
    expect(parseScaleForm({ name: "S3", "letter:0": "A", "min:0": "50", "point:0": "3", "letter:1": "B", "min:1": "40", "point:1": "4", "letter:2": "F", "min:2": "0", "point:2": "0" })).toEqual({ ok: false, errors: { "point:1": "pointOrder" } });
    expect(parseScaleForm({ name: "S4", "letter:0": "F", "min:0": "0", "point:0": "0", "letter:1": "", "min:1": "", "point:1": "" })).toEqual({ ok: false, errors: { bands: "tooFew" } });
  });
});

describe("describeBands", () => {
  it("one line for the audit log", () => {
    expect(describeBands([{ letter: "F", minPercent: 0, maxPercent: 32.99, point: 0 }, { letter: "A+", minPercent: 33, maxPercent: 100, point: 5 }])).toBe("A+ 33–100 5.00; F 0–32.99 0.00");
    expect(describeBands([])).toBe("comment-only");
  });
});

describe("pickScale", () => {
  const all = { id: 1, level: null, isDefault: true };
  const allOther = { id: 2, level: null, isDefault: false };
  const pre = { id: 3, level: "PRE_PRIMARY" as const, isDefault: false };
  const preDefault = { id: 4, level: "PRE_PRIMARY" as const, isDefault: true };
  it("the level's default first, then any of the level, then the default for every level", () => {
    expect(pickScale([all, allOther, pre, preDefault], "PRE_PRIMARY")?.id).toBe(4);
    expect(pickScale([all, allOther, pre], "PRE_PRIMARY")?.id).toBe(3);
    expect(pickScale([allOther, all, pre], "SECONDARY")?.id).toBe(1);
    expect(pickScale([allOther, pre], "SECONDARY")?.id).toBe(2);
    expect(pickScale([pre], "SECONDARY")?.id).toBe(3);
    expect(pickScale([], "SECONDARY")).toBeNull();
  });
});
