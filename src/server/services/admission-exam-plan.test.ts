import { describe, expect, it } from "vitest";
import { capacity, hundredths, marksInOrder, parseExamSubjects, placeRolls, readExamSubjects, readRooms, subjectTotal } from "./admission-exam-plan";

describe("placeRolls", () => {
  const rooms = [{ name: "101", seats: 2 }, { name: "102", seats: 3 }];
  it("fills the rooms in order, by roll", () => {
    const { places, short } = placeRolls([3, 1, 2, 5], rooms);
    expect(short).toBe(0);
    expect(places.get(1)).toEqual({ room: "101", seat: 1 });
    expect(places.get(2)).toEqual({ room: "101", seat: 2 });
    expect(places.get(3)).toEqual({ room: "102", seat: 1 });
    expect(places.get(5)).toEqual({ room: "102", seat: 2 });
  });
  it("says how many have no seat", () => {
    const { places, short } = placeRolls([1, 2, 3, 4, 5, 6, 7], rooms);
    expect(short).toBe(2);
    expect(places.has(6)).toBe(false);
    expect(places.get(5)).toEqual({ room: "102", seat: 3 });
  });
  it("no rooms: nobody placed", () => {
    expect(placeRolls([1, 2], []).short).toBe(2);
    expect(capacity(rooms)).toBe(5);
  });
});

describe("parseExamSubjects", () => {
  it("reads Bangla lines, empty = total only", () => {
    expect(parseExamSubjects("বাংলা, ৩০\nইংরেজি,30\n\nগণিত | ৪০")).toEqual({ ok: true, subjects: [{ name: "বাংলা", full: 30 }, { name: "ইংরেজি", full: 30 }, { name: "গণিত", full: 40 }] });
    expect(parseExamSubjects("  ")).toEqual({ ok: true, subjects: [] });
  });
  it("refuses bad lines", () => {
    expect(parseExamSubjects("বাংলা")).toEqual({ ok: false, error: "line", line: 1 });
    expect(parseExamSubjects("বাংলা, 0")).toEqual({ ok: false, error: "full", line: 1 });
    expect(parseExamSubjects("Bangla, 30\nbangla, 20")).toEqual({ ok: false, error: "duplicate", line: 2 });
    expect(parseExamSubjects("a, 500\nb, 500")).toEqual({ ok: false, error: "total" });
    expect(parseExamSubjects(Array.from({ length: 11 }, (_, i) => `s${i}, 5`).join("\n"))).toEqual({ ok: false, error: "tooMany" });
  });
});

describe("subjectTotal", () => {
  const subjects = [{ name: "বাংলা", full: 30 }, { name: "গণিত", full: 40 }];
  it("adds the subjects without float errors", () => {
    expect(subjectTotal(subjects, ["২৫.৫", "0.1"])).toEqual({ ok: true, total: "25.60", marks: { "বাংলা": "25.50", "গণিত": "0.10" } });
    expect(subjectTotal(subjects, ["30", "40"])).toEqual({ ok: true, total: "70.00", marks: { "বাংলা": "30.00", "গণিত": "40.00" } });
  });
  it("all empty = no marks yet", () => {
    expect(subjectTotal(subjects, ["", " "])).toEqual({ ok: true, total: null, marks: null });
  });
  it("refuses a half-filled row, a wrong mark and one above full", () => {
    expect(subjectTotal(subjects, ["20", ""])).toEqual({ ok: false, error: "incomplete", index: 1 });
    expect(subjectTotal(subjects, ["2x", "1"])).toEqual({ ok: false, error: "marks", index: 0 });
    expect(subjectTotal(subjects, ["31", "1"])).toEqual({ ok: false, error: "over", index: 0 });
  });
  it("reads back in order", () => {
    expect(marksInOrder(subjects, { "গণিত": "40.00", "বাংলা": "25.50" })).toEqual(["25.5", "40"]);
    expect(marksInOrder(subjects, null)).toEqual(["", ""]);
    expect(hundredths("১.৫")).toBe(150);
  });
});

describe("readers", () => {
  it("drop bad rows", () => {
    expect(readRooms([{ name: "1", seats: 3 }, { name: 2, seats: 1 }, "x"])).toEqual([{ name: "1", seats: 3 }]);
    expect(readExamSubjects({})).toEqual([]);
  });
});
