import { describe, expect, it } from "vitest";
import { classRows, percent, staffCounts } from "./head-count-rules";

describe("classRows", () => {
  it("adds up by class in the school's order; groups only where a class has them", () => {
    const { rows, total } = classRows(
      [
        { classId: 9, groupId: 1, gender: "MALE", n: 6 },
        { classId: 9, groupId: 2, gender: "FEMALE", n: 4 },
        { classId: 9, groupId: 1, gender: "FEMALE", n: 5 },
        { classId: 1, groupId: null, gender: "MALE", n: 10 },
        { classId: 1, groupId: null, gender: "FEMALE", n: 8 },
        { classId: 1, groupId: null, gender: "OTHER", n: 1 },
      ],
      [1, 9],
    );
    expect(rows.map((r) => [r.classId, r.male, r.female, r.other, r.total])).toEqual([
      [1, 10, 8, 1, 19],
      [9, 6, 9, 0, 15],
    ]);
    expect(rows[0].groups).toEqual([]);
    expect(rows[1].groups.map((g) => [g.groupId, g.male, g.female, g.total])).toEqual([
      [1, 6, 5, 11],
      [2, 0, 4, 4],
    ]);
    expect(total).toEqual({ male: 16, female: 17, other: 1, total: 34 });
  });

  it("students without a group in a class with groups: a 'no group' line last, so the lines add up", () => {
    const { rows } = classRows(
      [
        { classId: 9, groupId: null, gender: "MALE", n: 2 },
        { classId: 9, groupId: 3, gender: "MALE", n: 5 },
      ],
      [9],
    );
    expect(rows[0].groups.map((g) => g.groupId)).toEqual([3, null]);
  });

  it("nothing studying: no rows, zero total", () => {
    expect(classRows([], [1, 2])).toEqual({ rows: [], total: { male: 0, female: 0, other: 0, total: 0 } });
  });
});

describe("staffCounts", () => {
  it("splits teachers and staff; blank gender is counted, not lost", () => {
    expect(
      staffCounts([
        { category: "TEACHER", gender: "MALE", n: 6 },
        { category: "TEACHER", gender: "FEMALE", n: 4 },
        { category: "TEACHER", gender: null, n: 1 },
        { category: "STAFF", gender: "MALE", n: 2 },
      ]),
    ).toEqual({ teachers: { male: 6, female: 4, blank: 1, total: 11 }, staff: { male: 2, female: 0, blank: 0, total: 2 } });
  });
});

describe("percent", () => {
  it("rounds, and is 0 (not NaN) for an empty school", () => {
    expect([percent(95, 188), percent(93, 188), percent(0, 0)]).toEqual([51, 49, 0]);
  });
});
