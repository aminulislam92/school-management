// npm test — time attendance's settings (T23.1): the defaults, the stored ways to punch, the form.
import { describe, expect, it } from "vitest";
import { DEFAULT_TA, methodsOf, parseTaForm, type TaValues } from "./ta-rules";

const good: TaValues = {
  morningStart: "08:00", morningEnd: "13:00", dayStart: "12:30", dayEnd: "17:30", studentMorningLate: "08:15", studentDayLate: "12:45",
  graceMinutes: "10", halfDayAfterMinutes: "0", earlyLeaveMinutes: "0", lateToAbsent: "3", exitAfterMinutes: "30",
  staffMethods: ["FACE", "FINGER", "x"], studentMethods: ["CARD"], smsArrival: "on", smsDeparture: "", bioSync: "on",
};

describe("time attendance settings (T23.1)", () => {
  it("stored ways to punch: known ones only, in order; none = the defaults", () => {
    expect(methodsOf(["CARD", "EYE", "FINGER"], ["FACE"])).toEqual(["FINGER", "CARD"]);
    expect(methodsOf(null, ["FACE"])).toEqual(["FACE"]);
    expect(methodsOf([], ["FACE"])).toEqual(["FACE"]);
  });

  it("a good form; the defaults are a good form too", () => {
    expect(parseTaForm(good)).toEqual({ ok: true, data: { ...DEFAULT_TA, lateToAbsent: 3, staffMethods: ["FINGER", "FACE"], studentMethods: ["CARD"], smsArrival: true, smsDeparture: false } });
  });

  it("every problem at once: a bad time, an end before the start, out of range, no way to punch", () => {
    expect(parseTaForm({ ...good, morningStart: "8am", dayEnd: "12:00", graceMinutes: "200", exitAfterMinutes: "", lateToAbsent: "1.5", studentMethods: [] })).toEqual({
      ok: false,
      errors: { morningStart: "time", dayEnd: "endBeforeStart", graceMinutes: "range", exitAfterMinutes: "range", lateToAbsent: "range", studentMethods: "methods" },
    });
  });
});
