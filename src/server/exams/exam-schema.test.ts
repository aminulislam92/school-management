import { describe, expect, it } from "vitest";
import { parseExamForm, parseSubjectGrid, type ExamValues } from "./exam-schema";

const v = (over: Partial<ExamValues> = {}): ExamValues => ({ sessionId: "3", name: "  অর্ধবার্ষিক   পরীক্ষা ", type: "HALF_YEARLY", startDate: "2026-06-10", endDate: "2026-06-20", classIds: ["9", "10", "9"], ...over });

describe("exam form", () => {
  it("cleans a good exam; dates may be left out", () => {
    expect(parseExamForm(v())).toEqual({ ok: true, data: { sessionId: 3, name: "অর্ধবার্ষিক পরীক্ষা", type: "HALF_YEARLY", startDate: "2026-06-10", endDate: "2026-06-20", classIds: [9, 10] } });
    expect(parseExamForm(v({ startDate: "", endDate: "" }))).toMatchObject({ ok: true, data: { startDate: null, endDate: null } });
  });

  it("every problem at once", () => {
    expect(parseExamForm(v({ sessionId: "", name: "a", type: "FINAL", endDate: "2026-06-01", classIds: [] }))).toEqual({
      ok: false, errors: { sessionId: "session", name: "name", type: "type", endDate: "endBeforeStart", classIds: "classes" },
    });
    expect(parseExamForm(v({ startDate: "10/06/2026" }))).toMatchObject({ ok: false, errors: { startDate: "date" } });
  });
});

describe("one class's subject grid", () => {
  it("empty pass = 33%; Bangla digits; a date per subject", () => {
    const r = parseSubjectGrid({ "5:writtenFull": "৭০", "5:mcqFull": "30", "5:examDate": "2026-06-11", "6:writtenFull": "100", "6:writtenPass": "40" }, [5, 6]);
    expect(r).toEqual({
      ok: true,
      rows: [
        { id: 5, examDate: "2026-06-11", writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, practicalFull: 0, practicalPass: 0 },
        { id: 6, examDate: null, writtenFull: 100, writtenPass: 40, mcqFull: 0, mcqPass: 0, practicalFull: 0, practicalPass: 0 },
      ],
    });
  });

  it("the switches (T9.1) only when the grid sent them", () => {
    const r = parseSubjectGrid({ "5:writtenFull": "50", "5:rules": "1", "5:marksMode": "OPTIONAL", "5:inRoutine": "on", "6:writtenFull": "50" }, [5, 6]);
    expect(r.ok && r.rows.map((x) => x.rules)).toEqual([{ marksMode: "OPTIONAL", counts: false, inRoutine: true }, undefined]);
    const bad = parseSubjectGrid({ "5:writtenFull": "50", "5:rules": "1", "5:marksMode": "X" }, [5]);
    expect(bad.ok && bad.rows[0].rules).toEqual({ marksMode: "REQUIRED", counts: false, inRoutine: false });
  });

  it("reports each bad row", () => {
    expect(parseSubjectGrid({ "1:writtenFull": "50", "1:writtenPass": "60", "2:writtenFull": "", "3:writtenFull": "x", "4:writtenFull": "150", "4:mcqFull": "60" }, [1, 2, 3, 4])).toEqual({
      ok: false, errors: { 1: "passAboveFull", 2: "noMarks", 3: "negative", 4: "tooMany" },
    });
  });
});
