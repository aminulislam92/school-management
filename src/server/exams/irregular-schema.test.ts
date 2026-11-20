import { describe, expect, it } from "vitest";
import { DEFAULT_OLD_SPLIT, irregularExtras, parseSplitForm, readSplit, splitFor } from "./irregular-schema";

describe("old splits", () => {
  const s = { writtenFull: 50, writtenPass: 17, mcqFull: 0, mcqPass: 0, practicalFull: 0, practicalPass: 0 };
  it("reads a stored split, refuses a broken one", () => {
    expect(readSplit(s)).toEqual(s);
    expect(readSplit({ ...s, writtenPass: 60 })).toBeNull();
    expect(readSplit({ writtenFull: 50 })).toBeNull();
    expect(readSplit(null)).toBeNull();
  });
  it("own split, else the last exam's, else 100 written", () => {
    const last = { ...s, writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10 };
    expect(splitFor(s, last)).toEqual(s);
    expect(splitFor(null, last)).toEqual(last);
    expect(splitFor(null, null)).toEqual(DEFAULT_OLD_SPLIT);
    expect(DEFAULT_OLD_SPLIT).toMatchObject({ writtenFull: 100, writtenPass: 33 });
  });
  it("the form: empty pass is 33%, all empty forgets it", () => {
    expect(parseSplitForm({ writtenFull: "৭০", mcqFull: "30" })).toEqual({ ok: true, split: { writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, practicalFull: 0, practicalPass: 0 } });
    expect(parseSplitForm({})).toEqual({ ok: true, split: null });
    expect(parseSplitForm({ writtenFull: "50", writtenPass: "60" })).toEqual({ ok: false, error: "passAboveFull" });
    expect(parseSplitForm({ writtenFull: "-5" })).toEqual({ ok: false, error: "negative" });
  });
});

describe("irregularExtras", () => {
  // Class 10 (id 10) has 101/102 Bangla (parent 1) and 109; the old curriculum had 156 (id 7)
  // and a two-paper old subject (parent 8: papers 81, 82)
  const setup = [
    { classId: 10, subjectId: 11, paperOfId: 1 },
    { classId: 10, subjectId: 12, paperOfId: 1 },
    { classId: 10, subjectId: 9, paperOfId: null },
  ];
  const papers = new Map([[8, [81, 82]], [1, [11, 12]]]);
  it("adds only what isn't in the setup or the exam, papers for a two-paper subject", () => {
    const plan = irregularExtras([{ classId: 10, subjectIds: [1, 9, 7, 8] }, { classId: 10, subjectIds: [7] }], setup, papers, []);
    expect(plan).toEqual([{ classId: 10, subjectId: 7 }, { classId: 10, subjectId: 81 }, { classId: 10, subjectId: 82 }]);
  });
  it("nothing twice", () => {
    expect(irregularExtras([{ classId: 10, subjectIds: [7] }], setup, papers, [{ classId: 10, subjectId: 7 }])).toEqual([]);
  });
});
