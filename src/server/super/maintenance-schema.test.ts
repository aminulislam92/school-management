import { describe, expect, it } from "vitest";
import { MAINTENANCE_NOTE_MAX, parseMaintenanceForm, toDhakaInput } from "./maintenance-schema";

const NOW = new Date("2026-11-19T12:00:00Z"); // 18:00 in Dhaka
const form = (v: Record<string, string>) => (name: string) => v[name] ?? null;

describe("maintenance form", () => {
  it("switches on with a note and an end in Dhaka time", () => {
    const r = parseMaintenanceForm(form({ on: "on", note: "  নতুন   আপডেট ", until: "2026-11-19T22:00" }), NOW);
    expect(r).toEqual({ ok: true, value: { on: true, note: "নতুন আপডেট", until: new Date("2026-11-19T16:00:00Z") } });
  });

  it("on without a note or an end", () => {
    expect(parseMaintenanceForm(form({ on: "on" }), NOW)).toEqual({ ok: true, value: { on: true, note: null, until: null } });
  });

  it("switching off forgets the note and the end", () => {
    expect(parseMaintenanceForm(form({ note: "x", until: "2026-11-19T22:00" }), NOW)).toEqual({ ok: true, value: { on: false, note: null, until: null } });
  });

  it("refuses a long note, HTML and a wrong end", () => {
    expect(parseMaintenanceForm(form({ on: "on", note: "x".repeat(MAINTENANCE_NOTE_MAX + 1) }), NOW)).toEqual({ ok: false, error: "noteLong" });
    expect(parseMaintenanceForm(form({ on: "on", note: "<b>hi</b>" }), NOW)).toEqual({ ok: false, error: "noteHtml" });
    for (const until of ["2026-11-19T17:00", "2026-12-01T10:00", "tomorrow"]) {
      expect(parseMaintenanceForm(form({ on: "on", until }), NOW)).toEqual({ ok: false, error: "until" });
    }
  });

  it("shows a saved end back in Dhaka time", () => {
    expect(toDhakaInput(new Date("2026-11-19T16:00:00Z"))).toBe("2026-11-19T22:00");
    expect(toDhakaInput(null)).toBe("");
  });
});
