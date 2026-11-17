import { describe, expect, it } from "vitest";
import { cleanNote, coversSheet, entryState, parseDeadline, parseExtensionForm, parseRequestForm, parseUntil, REQUEST_REASON_MAX } from "./marks-window";

const at = (s: string) => new Date(s);
const deadline = at("2026-11-20T17:59:00Z"); // 20 Nov 23:59 Dhaka
const sheet = { sectionId: 4, examSubjectId: 31 };
const base = { locked: false, deadline, isAdmin: false, extensions: [], sheet, now: at("2026-11-19T06:00:00Z") };

describe("entryState", () => {
  it("before the deadline (and at it) a teacher may enter; after it not", () => {
    expect(entryState(base)).toEqual({ open: true, why: "beforeDeadline", until: deadline });
    expect(entryState({ ...base, now: deadline }).open).toBe(true);
    expect(entryState({ ...base, now: at("2026-11-20T18:00:00Z") })).toEqual({ open: false, why: "closed", deadline });
  });

  it("no deadline: always open; the admin: always open; locked: nobody", () => {
    expect(entryState({ ...base, deadline: null, now: at("2027-01-01T00:00:00Z") })).toEqual({ open: true, why: "noDeadline", until: null });
    expect(entryState({ ...base, isAdmin: true, now: at("2026-12-01T00:00:00Z") })).toEqual({ open: true, why: "admin", until: null });
    expect(entryState({ ...base, locked: true, isAdmin: true })).toEqual({ open: false, why: "locked", deadline });
  });

  it("after the deadline: an extension for the whole exam or for this sheet, until it runs out", () => {
    const now = at("2026-11-22T06:00:00Z");
    const whole = { sectionId: null, examSubjectId: null, until: at("2026-11-23T17:59:00Z") };
    const mine = { sectionId: 4, examSubjectId: 31, until: at("2026-11-24T17:59:00Z") };
    const other = { sectionId: 4, examSubjectId: 32, until: at("2026-11-30T17:59:00Z") };
    const over = { sectionId: null, examSubjectId: null, until: at("2026-11-21T17:59:00Z") };
    expect(entryState({ ...base, now, extensions: [whole] })).toEqual({ open: true, why: "extended", until: whole.until });
    expect(entryState({ ...base, now, extensions: [whole, mine, other] })).toEqual({ open: true, why: "extended", until: mine.until });
    expect(entryState({ ...base, now, extensions: [other, over] }).open).toBe(false);
    expect(entryState({ ...base, now, locked: true, extensions: [whole] }).why).toBe("locked");
  });
});

describe("parseDeadline / parseExtensionForm", () => {
  const now = at("2026-11-16T12:00:00Z");
  it("deadline: empty = none, a Dhaka time, else an error", () => {
    expect(parseDeadline("")).toEqual({ ok: true, deadline: null });
    expect(parseDeadline("2026-11-20T23:59")).toEqual({ ok: true, deadline });
    expect(parseDeadline("2026-02-30T10:00")).toEqual({ ok: false, error: "time" });
  });
  it("extension: teacher, whole exam or one sheet, a time ahead (at most 30 days), a reason", () => {
    expect(parseExtensionForm({ staffId: "7", sheet: "", until: "2026-11-20T23:59", reason: " অসুস্থ  ছিলেন " }, now)).toEqual({ ok: true, data: { staffId: 7, sheet: null, until: deadline, reason: "অসুস্থ ছিলেন" } });
    expect(parseExtensionForm({ staffId: "7", sheet: "4:31", until: "2026-11-20T23:59", reason: "late" }, now)).toEqual({ ok: true, data: { staffId: 7, sheet, until: deadline, reason: "late" } });
    expect(parseExtensionForm({ staffId: "", sheet: "x", until: "2026-11-16T10:00", reason: "a" }, now)).toEqual({ ok: false, errors: { staffId: "teacher", sheet: "sheet", until: "past", reason: "reason" } });
    expect(parseExtensionForm({ staffId: "7", sheet: "", until: "2027-01-30T10:00", reason: "late" }, now)).toEqual({ ok: false, errors: { until: "tooFar" } });
  });
});

describe("requests", () => {
  const now = at("2026-11-16T12:00:00Z");
  it("a reason of at least 3 characters; this sheet or all sheets", () => {
    expect(parseRequestForm({ reason: "  খাতা  দেরিতে পেয়েছি " })).toEqual({ ok: true, data: { all: false, reason: "খাতা দেরিতে পেয়েছি" } });
    expect(parseRequestForm({ reason: "late scripts", all: "on" })).toEqual({ ok: true, data: { all: true, reason: "late scripts" } });
    expect(parseRequestForm({ reason: " ab " })).toEqual({ ok: false, errors: { reason: "reason" } });
    const r = parseRequestForm({ reason: "ক".repeat(REQUEST_REASON_MAX + 9) });
    expect(r.ok && r.data.reason.length).toBe(REQUEST_REASON_MAX);
  });
  it("the admin's end time and note", () => {
    expect(parseUntil("2026-11-20T23:59", now)).toEqual({ ok: true, until: deadline });
    expect(parseUntil("2026-11-16T17:00", now)).toEqual({ ok: false, error: "past" });
    expect(parseUntil("nope", now)).toEqual({ ok: false, error: "time" });
    expect(cleanNote("  আগে  জানাননি ")).toBe("আগে জানাননি");
  });
  it("a request without a sheet covers every sheet", () => {
    expect(coversSheet({ sectionId: null, examSubjectId: null }, sheet)).toBe(true);
    expect(coversSheet({ sectionId: 4, examSubjectId: 31 }, sheet)).toBe(true);
    expect(coversSheet({ sectionId: 4, examSubjectId: 32 }, sheet)).toBe(false);
  });
});
