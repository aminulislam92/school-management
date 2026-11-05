import { describe, expect, it } from "vitest";
import { parseRooms, rollRanges, seatPlan } from "./seat-plan";

describe("rooms as typed", () => {
  it("one per line, Bangla digits, comma or other separators", () => {
    expect(parseRooms("১০১, ৪০\nHall-2,60\n\n  Room 3 ; 5  ")).toEqual({ ok: true, rooms: [{ name: "১০১", seats: 40 }, { name: "Hall-2", seats: 60 }, { name: "Room 3", seats: 5 }] });
  });
  it("says which line is wrong", () => {
    expect(parseRooms("")).toEqual({ ok: false, error: "empty" });
    expect(parseRooms("101, 40\n102")).toEqual({ ok: false, error: "line", line: 2 });
    expect(parseRooms("101, 0")).toEqual({ ok: false, error: "seats", line: 1 });
    expect(parseRooms("101, 40\n101, 30")).toEqual({ ok: false, error: "duplicate", line: 2 });
  });
});

const st = (id: number, classKey: number, section: string, roll: number) => ({ id, classKey, section, roll });
const students = [st(1, 6, "B", 1), st(2, 6, "A", 2), st(3, 6, "A", 1), st(4, 7, "A", 1), st(5, 7, "A", 2), st(6, 7, "A", 3)];

describe("seat plan", () => {
  it("in order: class, section, roll; rooms filled one after another", () => {
    const p = seatPlan(students, [{ name: "101", seats: 4 }, { name: "102", seats: 4 }], false, [6, 7]);
    expect(p.seats.map((s) => `${s.room}/${s.seat}:${s.student.id}`)).toEqual(["101/1:3", "101/2:2", "101/3:1", "101/4:4", "102/1:5", "102/2:6"]);
    expect([p.students, p.capacity, p.short]).toEqual([6, 8, 0]);
  });
  it("mixed: one from each class in turn, the rest in order when one class runs out", () => {
    const p = seatPlan([...students, st(7, 7, "A", 4)], [{ name: "101", seats: 10 }], true, [6, 7]);
    expect(p.seats.map((s) => s.student.id)).toEqual([3, 4, 2, 5, 1, 6, 7]);
  });
  it("too few seats: says how many are missing", () => {
    const p = seatPlan(students, [{ name: "101", seats: 4 }], false, [6, 7]);
    expect([p.seats.length, p.short]).toEqual([4, 2]);
  });
  it("roll ranges for the door list", () => {
    expect(rollRanges([5, 1, 2, 3, 7, 8, 3])).toEqual([[1, 3], [5, 5], [7, 8]]);
  });
});
