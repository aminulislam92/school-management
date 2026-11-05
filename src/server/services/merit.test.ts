import { describe, expect, it } from "vitest";
import { meritPlaces } from "./merit";

describe("merit list", () => {
  it("GPA, then total marks, then roll; places in the class and in the section", () => {
    const p = meritPlaces([
      { id: 1, gpa: 4.5, total: 700, roll: 1, sectionId: 10 },
      { id: 2, gpa: 5, total: 650, roll: 2, sectionId: 10 },
      { id: 3, gpa: 4.5, total: 720, roll: 3, sectionId: 11 },
      { id: 4, gpa: 4.5, total: 700, roll: 4, sectionId: 11 },
      { id: 5, gpa: 0, total: 500, roll: 5, sectionId: 10 },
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
    expect(meritPlaces([{ id: 1, gpa: null, total: 0, roll: 1, sectionId: 1 }]).get(1)).toEqual({ class: null, section: null });
  });
});
