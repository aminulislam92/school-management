import { describe, expect, it } from "vitest";
import { highestMarks, meritPlaces } from "./merit";

describe("merit list", () => {
  it("GPA, then total marks, then roll; places in the class and in the section", () => {
    const p = meritPlaces([
      { id: 1, gpa: 4.5, total: 700, roll: 1, sectionId: 10, passed: true, failed: 0 },
      { id: 2, gpa: 5, total: 650, roll: 2, sectionId: 10, passed: true, failed: 0 },
      { id: 3, gpa: 4.5, total: 720, roll: 3, sectionId: 11, passed: true, failed: 0 },
      { id: 4, gpa: 4.5, total: 700, roll: 4, sectionId: 11, passed: true, failed: 0 },
      { id: 5, gpa: 0, total: 500, roll: 5, sectionId: 10, passed: false, failed: 1 },
    ]);
    expect([...p.entries()].sort((a, b) => a[0] - b[0])).toEqual([
      [1, { class: 3, section: 2 }],
      [2, { class: 1, section: 1 }],
      [3, { class: 2, section: 1 }],
      [4, { class: 4, section: 2 }],
      [5, { class: 5, section: 3 }],
    ]);
  });

  it("no GPA (comment-only): no place", () => {
    expect(meritPlaces([{ id: 1, gpa: null, total: 0, roll: 1, sectionId: 1, passed: true, failed: 0 }]).get(1)).toEqual({ class: null, section: null });
  });

  it("the failed follow the passed: fewer failed subjects first, then total marks, then roll", () => {
    const p = meritPlaces([
      { id: 1, gpa: 0, total: 600, roll: 1, sectionId: 10, passed: false, failed: 3 }, // most marks, but 3 subjects
      { id: 2, gpa: 0, total: 380, roll: 2, sectionId: 10, passed: false, failed: 1 },
      { id: 3, gpa: 1, total: 300, roll: 3, sectionId: 11, passed: true, failed: 0 }, // passed, however low
      { id: 4, gpa: 0, total: 420, roll: 4, sectionId: 11, passed: false, failed: 1 },
      { id: 5, gpa: 0, total: 420, roll: 5, sectionId: 10, passed: false, failed: 1 }, // same as 4: smaller roll first
    ]);
    const order = [...p.entries()].sort((a, b) => a[1].class! - b[1].class!).map(([id]) => id);
    expect(order).toEqual([3, 4, 5, 2, 1]);
    expect(p.get(2)).toEqual({ class: 4, section: 2 }); // in section 10: 5 then 2
  });
});

describe("highestMarks", () => {
  const sub = (key: string, obtained: number, absent = false, missing = false) => ({ key, obtained, absent, missing });
  it("the best marks per subject among regular students who sat it", () => {
    const m = highestMarks([
      { irregular: false, subjects: [sub("101", 78.5), sub("109", 60)] },
      { irregular: false, subjects: [sub("101", 91), sub("109", 0, true)] },
      { irregular: true, subjects: [sub("101", 99)] }, // a board candidate: not counted
      { irregular: false, subjects: [sub("109", 55), sub("134", 0, false, true)] },
    ]);
    expect(Object.fromEntries(m)).toEqual({ "101": 91, "109": 60 });
  });
});
