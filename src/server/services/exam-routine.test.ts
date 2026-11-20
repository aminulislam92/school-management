import { describe, expect, it } from "vitest";
import { buildRoutine, clockLabel, differentStudents, parseRoutineForm, parseSitting, type RoutineSubject } from "./exam-routine";

const sub = (id: number, classId: number, code: string, examDate: string | null, over: Partial<RoutineSubject> = {}): RoutineSubject => ({
  id, classId, subjectId: id, code, nameBn: code, nameEn: code, examDate, startTime: null, endTime: null, ...over,
});
const exam = { startDate: "2026-06-01", endDate: "2026-06-10", startTime: "10:00", endTime: "13:00" };

describe("buildRoutine", () => {
  // 5 June 2026 is a Friday (off); 4 June a holiday
  const off = new Set(["2026-06-05", "2026-06-04"]);
  const r = buildRoutine(exam, [6, 7], [
    sub(1, 6, "101", "2026-06-02"),
    sub(2, 7, "101", "2026-06-02"),
    sub(3, 6, "102", "2026-06-03", { startTime: "14:00", endTime: "16:00" }),
    sub(4, 6, "107", "2026-06-03"), // the same day, the morning: fine
    sub(5, 7, "107", "2026-06-03"),
    sub(6, 7, "109", "2026-06-03"), // the same class, the same time: a clash
    sub(7, 6, "109", "2026-06-05"), // a Friday
    sub(8, 6, "134", "2026-06-12"), // after the last day
    sub(9, 7, "150", null),
    sub(10, 8, "999", "2026-06-02"), // another class: not in this routine
  ], off);
  it("rows by date, columns by class, the usual time unless the subject has its own", () => {
    expect(r.dates.map((d) => d.date)).toEqual(["2026-06-02", "2026-06-03", "2026-06-05", "2026-06-12"]);
    const jun3 = r.dates[1].cells;
    expect(jun3[6].map((x) => [x.code, x.start, x.end, x.own])).toEqual([["107", "10:00", "13:00", false], ["102", "14:00", "16:00", true]]);
    expect(jun3[7].map((x) => x.code)).toEqual(["107", "109"]);
    expect(r.undated[7].map((x) => x.code)).toEqual(["150"]);
  });
  it("warns", () => {
    expect(r.warnings).toEqual([
      { kind: "offDay", classId: 6, date: "2026-06-05", code: "109" },
      { kind: "outside", classId: 6, date: "2026-06-12", code: "134" },
      { kind: "undated", classId: 7, code: "150" },
      { kind: "clash", classId: 7, date: "2026-06-03", codes: ["107", "109"] },
    ]);
  });
  it("no usual time: two subjects on a day are a clash; an irregular-only paper isn't", () => {
    const x = buildRoutine({ ...exam, startTime: null, endTime: null }, [6], [sub(1, 6, "101", "2026-06-02"), sub(2, 6, "102", "2026-06-02"), sub(3, 6, "O156", "2026-06-02", { irregularOnly: true })], new Set());
    expect(x.warnings).toEqual([{ kind: "clash", classId: 6, date: "2026-06-02", codes: ["101", "102"] }]);
  });
  it("papers for different students on one day are not a clash", () => {
    expect(differentStudents({ religion: "ISLAM" }, { religion: "HINDU" })).toBe(true);
    expect(differentStudents({ religion: "ISLAM" }, { religion: "ISLAM" })).toBe(false);
    expect(differentStudents({ groups: [1] }, { groups: [2] })).toBe(true);
    expect(differentStudents({ groups: [1, 2] }, { groups: [2] })).toBe(false);
    expect(differentStudents({ optional: true }, { optional: true })).toBe(true);
    expect(differentStudents({ religion: "ISLAM" }, undefined)).toBe(false);
    const x = buildRoutine(exam, [9], [
      sub(1, 9, "111", "2026-06-02", { who: { religion: "ISLAM" } }),
      sub(2, 9, "112", "2026-06-02", { who: { religion: "HINDU" } }),
      sub(3, 9, "101", "2026-06-02"),
    ], new Set());
    expect(x.warnings).toEqual([
      { kind: "clash", classId: 9, date: "2026-06-02", codes: ["101", "111"] },
      { kind: "clash", classId: 9, date: "2026-06-02", codes: ["101", "112"] },
    ]);
  });

  it("a sitting that ends before it starts", () => {
    expect(buildRoutine(exam, [6], [sub(1, 6, "101", "2026-06-02", { startTime: "12:00", endTime: "11:00" })], new Set()).warnings).toContainEqual({ kind: "badTime", classId: 6, code: "101" });
  });
});

describe("times", () => {
  it("reads as people say it", () => {
    expect(clockLabel("10:30", true)).toBe("সকাল ১০:৩০");
    expect(clockLabel("14:00", true)).toBe("দুপুর ২:০০");
    expect(clockLabel("14:00", false)).toBe("2:00 pm");
    expect(clockLabel("00:15", false)).toBe("12:15 am");
  });
  it("a sitting from the form", () => {
    expect(parseSitting("১০:০০", "13:00")).toEqual({ ok: true, value: { start: "10:00", end: "13:00" } });
    expect(parseSitting("", "")).toEqual({ ok: true, value: null });
    expect(parseSitting("10:00", "")).toEqual({ ok: false, error: "time" });
    expect(parseSitting("13:00", "10:00")).toEqual({ ok: false, error: "endBeforeStart" });
  });
});

describe("parseRoutineForm", () => {
  it("blank = clear, unless the classes differ now (then keep)", () => {
    const r = parseRoutineForm({
      "s:1:date": "2026-06-02", "s:1:start": "", "s:1:end": "",
      "s:2:date": "", "s:2:mixedDate": "1", "s:2:start": "", "s:2:end": "", "s:2:mixedTime": "1",
      "s:3:date": "", "s:3:start": "14:00", "s:3:end": "16:00",
    }, [1, 2, 3]);
    expect(r).toEqual({ ok: true, changes: [
      { subjectId: 1, date: "2026-06-02", sitting: null },
      { subjectId: 2, date: "keep", sitting: "keep" },
      { subjectId: 3, date: null, sitting: { start: "14:00", end: "16:00" } },
    ] });
  });
  it("reports bad rows", () => {
    expect(parseRoutineForm({ "s:1:date": "2026-02-30", "s:2:start": "9", "s:2:end": "10:00" }, [1, 2])).toEqual({ ok: false, errors: { 1: "date", 2: "time" } });
  });
});
