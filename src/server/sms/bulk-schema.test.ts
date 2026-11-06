import { describe, expect, it } from "vitest";
import { parseBulkForm, unknownVars } from "./bulk-schema";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("bulk SMS form", () => {
  it("variables the group has, and those it doesn't", () => {
    expect(unknownVars("{student_name} বকেয়া {amount} টাকা", "DUES")).toEqual([]);
    expect(unknownVars("{student_name} বকেয়া {amount} টাকা", "ALL")).toEqual(["amount"]);
    expect(unknownVars("প্রিয় {name}, সভা কাল। {student_name}", "STAFF")).toEqual(["student_name"]);
  });

  it("reads the group and what it needs", () => {
    expect(parseBulkForm(form({ group: "CLASS", classId: "৩", body: " আগামীকাল ছুটি। " }))).toEqual({ ok: true, data: { group: "CLASS", classId: 3, sectionId: null, body: "আগামীকাল ছুটি।", withLeft: false } });
    expect(parseBulkForm(form({ group: "ALL", classId: "3", body: "x" }))).toMatchObject({ ok: true, data: { classId: null } });
    expect(parseBulkForm(form({ group: "DUES", classId: "", body: "{amount}", withLeft: "on" }))).toMatchObject({ ok: true, data: { classId: null, withLeft: true } });
  });

  it("refuses: no group, no class/section, empty, too long, wrong variables", () => {
    expect(parseBulkForm(form({ group: "X", body: "" }))).toEqual({ ok: false, errors: { group: "group", body: "required" } });
    expect(parseBulkForm(form({ group: "SECTION", body: "x" }))).toEqual({ ok: false, errors: { sectionId: "sectionId" } });
    expect(parseBulkForm(form({ group: "ALL", body: "অ".repeat(601) }))).toEqual({ ok: false, errors: { body: "long" } });
    expect(parseBulkForm(form({ group: "ALL", body: "{amount} {foo}" }))).toEqual({ ok: false, errors: { body: "vars:{amount}, {foo}" } });
  });
});
