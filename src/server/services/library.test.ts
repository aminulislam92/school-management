import { describe, expect, it } from "vitest";
import { borrowLimit, cardExpiry, cardState, dueDateFor, fineFor, lateDaysOn, lendCheck, libraryReminders, renewDue, formatCardNumber, LIBRARY_DEFAULTS, parseLibrarySettings, settingsFromRow } from "./library";

const form = (o: Record<string, string> = {}) => (k: string) =>
  ({ cardMode: "SEPARATE", validity: "SESSION", validityMonths: "12", cardFee: "২০", lostCardFee: "50", studentLimit: "2", staffLimit: "5", studentLoanDays: "14", staffLoanDays: "30", finePerDay: "1", staffFinePerDay: "0", overdueBlocks: "on", ...o })[k] ?? null;

describe("library rules (T16.2)", () => {
  it("the settings form: money as Decimal text, Bangla digits, class limits only where written", () => {
    expect(parseLibrarySettings(form({ "class:9": "৩", "class:10": "" }), [9, 10])).toEqual({
      ok: true,
      value: { cardMode: "SEPARATE", validity: "SESSION", validityMonths: 12, cardFee: "20.00", lostCardFee: "50.00", studentLimit: 2, classLimits: { "9": 3 }, staffLimit: 5, studentLoanDays: 14, staffLoanDays: 30, finePerDay: "1.00", staffFinePerDay: "0.00", overdueBlocks: true, tcBlocks: false },
    });
    expect(parseLibrarySettings(form({ overdueBlocks: "" }), [])).toMatchObject({ ok: true, value: { overdueBlocks: false } });
    expect(parseLibrarySettings(form({ tcBlocks: "on" }), [])).toMatchObject({ ok: true, value: { tcBlocks: true } });
    expect(parseLibrarySettings(form({ cardFee: "" }), [])).toMatchObject({ ok: true, value: { cardFee: "0.00" } });
    expect(parseLibrarySettings(form({ cardMode: "X" }), [])).toEqual({ ok: false, error: "cardMode" });
    expect(parseLibrarySettings(form({ validityMonths: "0" }), [])).toEqual({ ok: false, error: "validityMonths" });
    expect(parseLibrarySettings(form({ finePerDay: "-1" }), [])).toEqual({ ok: false, error: "finePerDay" });
    expect(parseLibrarySettings(form({ studentLoanDays: "0" }), [])).toEqual({ ok: false, error: "studentLoanDays" });
    expect(parseLibrarySettings(form({ "class:9": "x" }), [9])).toEqual({ ok: false, error: "class:9" });
  });

  it("the stored row: defaults when none; unknown class keys dropped", () => {
    expect(settingsFromRow(null)).toEqual(LIBRARY_DEFAULTS);
    const d = (s: string) => ({ toFixed: () => s });
    expect(settingsFromRow({ ...LIBRARY_DEFAULTS, cardFee: d("20.00"), lostCardFee: d("0.00"), finePerDay: d("1.00"), staffFinePerDay: d("0.00"), classLimits: { "9": 3, x: 1, "10": -1 } })).toMatchObject({ cardFee: "20.00", classLimits: { "9": 3 } });
  });

  it("limits: the class's own, else the school's; staff their own", () => {
    const s = { studentLimit: 2, classLimits: { "9": 3, "11": 0 }, staffLimit: 5 };
    expect([borrowLimit(s, { kind: "student", classId: 9 }), borrowLimit(s, { kind: "student", classId: 10 }), borrowLimit(s, { kind: "student", classId: 11 }), borrowLimit(s, { kind: "student", classId: null }), borrowLimit(s, { kind: "staff" })]).toEqual([3, 2, 0, 2, 5]);
  });

  it("cards: the number; to the session's end, or months (the day before); expired from the date", () => {
    expect([formatCardNumber(2026, 7), formatCardNumber(2026, 12345)]).toEqual(["LIB-2026-0007", "LIB-2026-12345"]);
    expect(cardExpiry("2026-03-10", { validity: "SESSION", validityMonths: 12 }, "2026-12-31")).toBe("2026-12-31");
    expect(cardExpiry("2026-03-10", { validity: "SESSION", validityMonths: 6 }, null)).toBe("2026-09-09");
    expect(cardExpiry("2027-01-05", { validity: "SESSION", validityMonths: 12 }, "2026-12-31")).toBe("2028-01-04"); // the session is over
    expect(cardExpiry("2026-01-31", { validity: "MONTHS", validityMonths: 1 }, "2026-12-31")).toBe("2026-02-27");
    expect([cardState({ status: "ACTIVE", expiresOn: "2026-12-31" }, "2026-12-31"), cardState({ status: "ACTIVE", expiresOn: "2026-12-31" }, "2027-01-01"), cardState({ status: "LOST", expiresOn: "2026-01-01" }, "2027-01-01")]).toEqual(["ACTIVE", "EXPIRED", "LOST"]);
  });
});

describe("renewing (T16.3)", () => {
  it("months: only once ended or within 30 days of the end; session: whenever the end moves to a later session", () => {
    expect(renewDue("2026-12-31", "2027-07-09", "2027-01-10", "MONTHS")).toBe(true); // ended
    expect(renewDue("2027-07-09", "2027-07-11", "2027-01-12", "MONTHS")).toBe(false); // half a year left
    expect(renewDue("2027-07-09", "2027-12-19", "2027-06-20", "MONTHS")).toBe(true); // 19 days left
    expect(renewDue("2026-12-31", "2027-12-31", "2026-11-01", "SESSION")).toBe(true); // promoted early
    expect(renewDue("2026-12-31", "2026-12-31", "2026-11-01", "SESSION")).toBe(false); // the same end
  });
});

describe("lending (T16.5)", () => {
  it("due date, days late, the fine in paisa", () => {
    expect(dueDateFor("2026-12-25", 14)).toBe("2027-01-08");
    expect([lateDaysOn("2026-12-10", "2026-12-10"), lateDaysOn("2026-12-10", "2026-12-13"), lateDaysOn("2026-12-10", "2026-12-01")]).toEqual([0, 3, 0]);
    expect([fineFor(3, "1.50"), fineFor(0, "2.00"), fineFor(7, "0.00"), fineFor(10, "2.5"), fineFor(1, "12")]).toEqual(["4.50", "0.00", "0.00", "25.00", "12.00"]);
  });

  it("a book goes out only on a working card, to a member, within the limit; a late book stops it or only warns", () => {
    const ok = { cardState: "ACTIVE" as const, member: true, copyStatus: "AVAILABLE", bookActive: true, out: 1, limit: 2, late: 0, overdueBlocks: true };
    expect(lendCheck(ok)).toEqual({ ok: true, warnings: [] });
    expect(lendCheck({ ...ok, cardState: "EXPIRED" })).toEqual({ ok: false, reasons: ["expired"] });
    expect(lendCheck({ ...ok, cardState: "NONE", member: false })).toEqual({ ok: false, reasons: ["notMember", "noCard"] });
    expect(lendCheck({ ...ok, cardState: "LOST" })).toEqual({ ok: false, reasons: ["lost"] });
    expect(lendCheck({ ...ok, copyStatus: "ON_LOAN" })).toEqual({ ok: false, reasons: ["notAvailable"] });
    expect(lendCheck({ ...ok, bookActive: false })).toEqual({ ok: false, reasons: ["notAvailable"] });
    expect(lendCheck({ ...ok, out: 2 })).toEqual({ ok: false, reasons: ["limit"] });
    expect(lendCheck({ ...ok, late: 1 })).toEqual({ ok: false, reasons: ["overdue"] });
    expect(lendCheck({ ...ok, late: 1, overdueBlocks: false })).toEqual({ ok: true, warnings: ["overdue"] });
    expect(lendCheck({ ...ok, limit: 0, out: 0 })).toEqual({ ok: false, reasons: ["limit"] });
  });
});

describe("library reminders (T16.6)", () => {
  const today = "2026-12-10";
  it("a book due in 2 days, 1 or today: one 'due soon' per loan; further away: nothing", () => {
    const r = libraryReminders([{ id: 1, dueOn: "2026-12-12" }, { id: 2, dueOn: "2026-12-10" }, { id: 3, dueOn: "2026-12-13" }], [], today);
    expect(r).toEqual([
      { kind: "library.dueSoon", loanId: 1, days: 2, refKey: "lib-due:1" },
      { kind: "library.dueSoon", loanId: 2, days: 0, refKey: "lib-due:2" },
    ]);
  });
  it("a late book: on its first late day, then a new key each week", () => {
    const at = (due: string) => libraryReminders([{ id: 7, dueOn: due }], [], today)[0];
    expect(at("2026-12-09")).toEqual({ kind: "library.late", loanId: 7, days: 1, refKey: "lib-late:7:0" });
    expect(at("2026-12-03").refKey).toBe("lib-late:7:0"); // 7 days late: same week
    expect(at("2026-12-02")).toMatchObject({ days: 8, refKey: "lib-late:7:1" });
  });
  it("a card ending within 15 days, keyed by its end (a renewal reminds again later)", () => {
    expect(libraryReminders([], [{ id: 4, expiresOn: "2026-12-25" }, { id: 5, expiresOn: "2026-12-26" }, { id: 6, expiresOn: "2026-12-09" }], today)).toEqual([
      { kind: "library.cardEnding", cardId: 4, days: 15, refKey: "lib-card:4:2026-12-25" },
    ]);
  });
});
