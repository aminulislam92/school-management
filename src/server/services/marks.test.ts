import { describe, expect, it } from "vitest";
import { hasReligionSubject, markLabel, markTotal, parseMarkRow, sitsSubject, type StudentInfo } from "./marks";
import { withPass } from "./marks-split";

const student = (over: Partial<StudentInfo> = {}): StudentInfo => ({ groupId: null, religion: "ISLAM", electives: [], optionalSubjectId: null, ...over });
const sub = (id: number, over: { paperOfId?: number | null; religion?: "ISLAM" | "HINDU" | null } = {}) => ({ id, paperOfId: over.paperOfId ?? null, religion: over.religion ?? null });

describe("who sits a subject", () => {
  it("an irregular board candidate: only their own subjects (both papers of a two-paper one)", () => {
    const only = student({ only: [101, 136] });
    expect(sitsSubject(sub(101), [{ type: "COMPULSORY", groupId: null }], only)).toBe(true);
    expect(sitsSubject(sub(107), [{ type: "COMPULSORY", groupId: null }], only)).toBe(false);
    expect(sitsSubject(sub(1361, { paperOfId: 136 }), [{ type: "OPTIONAL", groupId: 1 }], only)).toBe(true);
    expect(sitsSubject(sub(107), [{ type: "COMPULSORY", groupId: null }], student({ only: null }))).toBe(true);
  });
  it("an old-curriculum subject only irregulars chose (T8.8): nobody else sits it", () => {
    const old = { ...sub(156), irregularOnly: true };
    expect(sitsSubject(old, [], student({ only: [156, 101] }))).toBe(true);
    expect(sitsSubject(old, [], student({ only: [101] }))).toBe(false);
    expect(sitsSubject(old, [], student())).toBe(false); // a regular student (a subject not in setup is otherwise everyone's)
    expect(sitsSubject(sub(156), [], student())).toBe(true);
  });
  it("compulsory: everyone, or only the subject's group", () => {
    expect(sitsSubject(sub(1), [{ type: "COMPULSORY", groupId: null }], student())).toBe(true);
    expect(sitsSubject(sub(2), [{ type: "COMPULSORY", groupId: 7 }], student({ groupId: 7 }))).toBe(true);
    expect(sitsSubject(sub(2), [{ type: "COMPULSORY", groupId: 7 }], student({ groupId: 8 }))).toBe(false);
    expect(sitsSubject(sub(2), [{ type: "COMPULSORY", groupId: 7 }, { type: "COMPULSORY", groupId: 8 }], student({ groupId: 8 }))).toBe(true);
  });

  it("a religion subject for every student's religion — or a warning", () => {
    const setup = [{ type: "RELIGION" as const, groupId: null, religion: "ISLAM" as const }, { type: "RELIGION" as const, groupId: null, religion: "HINDU" as const }, { type: "COMPULSORY" as const, groupId: null, religion: null }];
    expect(hasReligionSubject(setup, { groupId: null, religion: "HINDU" })).toBe(true);
    expect(hasReligionSubject(setup, { groupId: null, religion: "BUDDHIST" })).toBe(false); // would quietly sit none
    expect(hasReligionSubject([{ type: "COMPULSORY", groupId: null, religion: null }], { groupId: null, religion: "BUDDHIST" })).toBeNull(); // the class has none at all
    expect(hasReligionSubject([{ type: "RELIGION", groupId: 5, religion: "ISLAM" }], { groupId: 6, religion: "ISLAM" })).toBe(false); // only another group's
  });

  it("religion: only the student's own", () => {
    expect(sitsSubject(sub(3, { religion: "ISLAM" }), [{ type: "RELIGION", groupId: null }], student())).toBe(true);
    expect(sitsSubject(sub(4, { religion: "HINDU" }), [{ type: "RELIGION", groupId: null }], student())).toBe(false);
  });

  it("optional: an elective (per paper) or the 4th subject (as the two-paper parent)", () => {
    const setup = [{ type: "OPTIONAL" as const, groupId: 7 }];
    expect(sitsSubject(sub(10), setup, student({ groupId: 7, electives: [10] }))).toBe(true);
    expect(sitsSubject(sub(10), setup, student({ groupId: 7, optionalSubjectId: 10 }))).toBe(true);
    expect(sitsSubject(sub(11, { paperOfId: 9 }), setup, student({ groupId: 7, optionalSubjectId: 9 }))).toBe(true);
    expect(sitsSubject(sub(10), setup, student({ groupId: 7 }))).toBe(false);
  });

  it("a subject no longer in setup: shown for everyone", () => {
    expect(sitsSubject(sub(5), [], student())).toBe(true);
  });
});

describe("a typed mark", () => {
  const split = withPass({ writtenFull: 70, mcqFull: 30, practicalFull: 0 });

  it("Bangla digits, half marks, empty parts", () => {
    expect(parseMarkRow({ written: "৪৫.৫", mcq: "20" }, split)).toEqual({ ok: true, mark: { written: "45.50", mcq: "20.00", practical: null, isAbsent: false } });
    expect(parseMarkRow({ written: "0" }, split)).toEqual({ ok: true, mark: { written: "0.00", mcq: null, practical: null, isAbsent: false } });
    expect(parseMarkRow({ written: " ", mcq: "" }, split)).toEqual({ ok: true, mark: null });
  });

  it("absent wins over typed numbers", () => {
    expect(parseMarkRow({ written: "50", absent: true }, split)).toEqual({ ok: true, mark: { written: null, mcq: null, practical: null, isAbsent: true } });
  });

  it("never above full marks, only numbers, no marks in a part the subject doesn't have", () => {
    expect(parseMarkRow({ written: "71" }, split)).toEqual({ ok: false, error: "aboveFull", part: "written" });
    expect(parseMarkRow({ mcq: "abc" }, split)).toEqual({ ok: false, error: "number", part: "mcq" });
    expect(parseMarkRow({ mcq: "-1" }, split)).toEqual({ ok: false, error: "number", part: "mcq" });
    expect(parseMarkRow({ written: "10.555" }, split)).toEqual({ ok: false, error: "number", part: "written" });
    expect(parseMarkRow({ practical: "5" }, split)).toEqual({ ok: false, error: "noPart", part: "practical" });
  });

  it("total and the audit label", () => {
    const m = { written: "45.50", mcq: "20.25", practical: null, isAbsent: false };
    expect([markTotal(m), markTotal(null), markTotal({ ...m, isAbsent: true })]).toEqual(["65.75", null, null]);
    expect([markLabel(m), markLabel(null), markLabel({ written: null, mcq: null, practical: null, isAbsent: true })]).toEqual(["W 45.5 · M 20.25", "—", "absent"]);
  });
});
