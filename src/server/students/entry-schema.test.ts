import { describe, expect, it } from "vitest";
import { approvalNeeds, doubleRolls, ENTRY_KEYS, entryErrors, entryNeeds, type EntryValues, formOpen, parseEntry, parseEntryNo, readValues } from "./entry-schema";

const NOW = new Date("2027-01-10T06:00:00Z");
const opts = { sessionId: 1, admissionDate: "2027-01-01", needs: { group: false, parentsEn: false }, now: NOW };
export const values = (o: Partial<EntryValues> = {}): EntryValues => ({
  ...(Object.fromEntries(ENTRY_KEYS.map((k) => [k, ""])) as EntryValues),
  sectionId: "3", roll: "৭", nameBn: "রাহিম উদ্দিন", nameEn: "Rahim Uddin", dateOfBirth: "2015-03-01", gender: "MALE", religion: "ISLAM",
  fatherName: "করিম উদ্দিন", motherName: "সালমা বেগম", guardianRelation: "FATHER", phone: "০১৭১২৩৪৫৬৭৮",
  "present.division": "", sameAddress: "on", ...o,
});
const errorsOf = (v: EntryValues, o = opts) => {
  const r = parseEntry(v, o);
  return r.ok ? {} : r.errors;
};

describe("parseEntry", () => {
  it("asks the address, and nothing the family may leave out", () => {
    const e = errorsOf(values());
    expect(Object.keys(e).every((k) => k.startsWith("present."))).toBe(true);
    expect(e["present.division"]).toBe("division");
  });
  it("names wrong boxes by this form's names", () => {
    const e = errorsOf(values({ nameBn: "Rahim", nameEn: "", roll: "0", phone: "123", fatherName: "", guardianRelation: "OTHER", birthRegNo: "12" }));
    expect(e).toMatchObject({ nameBn: "nameBnScript", nameEn: "nameEn", roll: "roll", phone: "phone", fatherName: "personName", guardianName: "personName", guardianLabel: "guardianLabel", birthRegNo: "birthRegNo" });
  });
  it("a parent who has died can't be the guardian", () => {
    expect(errorsOf(values({ fatherDead: "on" })).guardianRelation).toBe("deadGuardian");
    expect(errorsOf(values({ fatherDead: "on", guardianRelation: "MOTHER" })).guardianRelation).toBeUndefined();
  });
  it("classes 9-12 give the group and the parents' English names", () => {
    const needs = entryNeeds({ level: "SECONDARY", hasGroups: true });
    expect(errorsOf(values(), { ...opts, needs })).toMatchObject({ groupId: "groupId", fatherNameEn: "nameEn", motherNameEn: "nameEn" });
    expect(entryNeeds({ level: "PRIMARY", hasGroups: false })).toEqual({ group: false, parentsEn: true });
  });
  it("every class asks the parents' English names; approving asks them only in 9-12 (T28.10)", () => {
    const six = entryNeeds({ level: "SECONDARY", hasGroups: false });
    expect(errorsOf(values(), { ...opts, needs: six })).toMatchObject({ fatherNameEn: "nameEn", motherNameEn: "nameEn" });
    expect(approvalNeeds({ level: "SECONDARY", hasGroups: false }).parentsEn).toBe(false);
    expect(approvalNeeds({ level: "SECONDARY", hasGroups: true }).parentsEn).toBe(true);
    expect(approvalNeeds({ level: "HIGHER_SECONDARY", hasGroups: false }).parentsEn).toBe(true);
  });
  it("refuses an impossible age", () => {
    expect(errorsOf(values({ dateOfBirth: "2026-05-01" })).dateOfBirth).toBe("age");
    expect(errorsOf(values({ dateOfBirth: "1990-05-01" })).dateOfBirth).toBe("age");
  });
});

it("entryErrors puts the admission rules' answers next to the right box", () => {
  expect(entryErrors({ "enrollment.roll": "rollTaken", "student.birthRegNo": "birthRegTaken:2027-0001", "student.present.union": "union", "guardians.0.name": "guardianName" }, "MOTHER"))
    .toEqual({ roll: "rollTaken", birthRegNo: "birthRegTaken:2027-0001", "present.union": "union", motherName: "guardianName" });
});

it("formOpen: the last day counts until midnight in Dhaka", () => {
  const f = { isOpen: true, closesOn: new Date("2027-01-10") };
  expect(formOpen(f, new Date("2027-01-10T17:59:00Z"))).toBe(true);
  expect(formOpen(f, new Date("2027-01-10T18:01:00Z"))).toBe(false);
  expect(formOpen({ isOpen: true, closesOn: null }, NOW)).toBe(true);
  expect(formOpen({ isOpen: false, closesOn: null }, NOW)).toBe(false);
});

it("small readers", () => {
  expect(parseEntryNo(" ১০২৪ ")).toBe(1024);
  expect(parseEntryNo("12a")).toBeNull();
  expect(readValues({ nameBn: "ক", roll: 5, extra: "x" })).toMatchObject({ nameBn: "ক", roll: "" });
  expect("extra" in readValues({ extra: "x" })).toBe(false);
  expect([...doubleRolls([{ sectionId: 1, roll: 2 }, { sectionId: 1, roll: 2 }, { sectionId: 2, roll: 2 }])]).toEqual(["1:2"]);
});
