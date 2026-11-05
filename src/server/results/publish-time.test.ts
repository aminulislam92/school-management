import { describe, expect, it } from "vitest";
import { checkPublishTime, defaultPublishTime, isVisible, parseDhakaTime, publishState, toDhakaInput } from "./publish-time";

const now = new Date("2026-11-05T15:00:00Z"); // 21:00 in Dhaka

describe("publish time (Dhaka, UTC+6)", () => {
  it("reads the input as Dhaka time and writes it back", () => {
    expect(parseDhakaTime("2026-11-07T10:00")?.toISOString()).toBe("2026-11-07T04:00:00.000Z");
    expect(parseDhakaTime("2026-11-07T03:30")?.toISOString()).toBe("2026-11-06T21:30:00.000Z"); // the day before in UTC
    expect(toDhakaInput(new Date("2026-11-06T21:30:00Z"))).toBe("2026-11-07T03:30");
  });

  it("refuses broken dates and times", () => {
    for (const s of ["", "2026-11-07", "2026-02-30T10:00", "2026-11-07T25:00", "2026-11-07T10:60", "07/11/2026 10:00"]) expect(parseDhakaTime(s)).toBeNull();
  });

  it("default is tomorrow 10:00 in Dhaka, even late in the evening", () => {
    expect(defaultPublishTime(now)).toBe("2026-11-06T10:00");
    expect(defaultPublishTime(new Date("2026-11-05T18:30:00Z"))).toBe("2026-11-07T10:00"); // 00:30 on the 6th in Dhaka
  });

  it("must be ahead (at least a minute) and at most 90 days", () => {
    expect(checkPublishTime("2026-11-05T21:00", now)).toEqual({ ok: false, error: "past" });
    expect(checkPublishTime("2026-11-05T21:01", now)).toMatchObject({ ok: true });
    expect(checkPublishTime("2027-03-01T10:00", now)).toEqual({ ok: false, error: "tooFar" });
    expect(checkPublishTime("soon", now)).toEqual({ ok: false, error: "time" });
  });

  it("scheduled until the time comes, then visible", () => {
    const b = { status: "PUBLISHED" as const, publishedAt: new Date("2026-11-06T04:00:00Z") };
    expect([publishState(b, now), isVisible(b, now)]).toEqual(["SCHEDULED", false]);
    const later = new Date("2026-11-06T04:00:00Z");
    expect([publishState(b, later), isVisible(b, later)]).toEqual(["PUBLISHED", true]);
    expect(isVisible({ status: "PROCESSED", publishedAt: null }, now)).toBe(false);
  });
});
