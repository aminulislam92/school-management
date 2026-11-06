import { describe, expect, it } from "vitest";
import { currentSubscription, graceEnd, nextState, reminderDue, subscriptionAccess, type SubRow } from "./subscription-state";

const D = (s: string) => new Date(s);
// A paid month: 1–30 November (Dhaka), as the super admin's form saves it.
const nov: SubRow = { id: 1, status: "ACTIVE", startsAt: D("2026-10-31T18:00:00Z"), endsAt: D("2026-11-30T17:59:59.999Z"), graceEndsAt: null };

describe("graceEnd", () => {
  it("the end of the 7th Dhaka day after the end day", () => {
    expect(graceEnd(nov.endsAt)).toEqual(D("2026-12-07T17:59:59.999Z"));
  });
});

describe("nextState", () => {
  it("nothing while it runs", () => {
    expect(nextState(nov, D("2026-11-20T06:00:00Z"), false)).toBeNull();
  });
  it("ended → GRACE with its end set", () => {
    expect(nextState(nov, D("2026-12-01T00:00:00Z"), false)).toEqual({ status: "GRACE", graceEndsAt: D("2026-12-07T17:59:59.999Z") });
    expect(nextState({ ...nov, status: "TRIAL" }, D("2026-12-01T00:00:00Z"), false)?.status).toBe("GRACE");
  });
  it("grace over → SUSPENDED; missed days go straight there", () => {
    const g = { ...nov, status: "GRACE" as const, graceEndsAt: graceEnd(nov.endsAt) };
    expect(nextState(g, D("2026-12-07T12:00:00Z"), false)).toBeNull();
    expect(nextState(g, D("2026-12-07T18:30:00Z"), false)).toEqual({ status: "SUSPENDED", graceEndsAt: g.graceEndsAt });
    expect(nextState(nov, D("2026-12-20T00:00:00Z"), false)?.status).toBe("SUSPENDED");
  });
  it("GRACE set by hand without a date gets one", () => {
    expect(nextState({ ...nov, status: "GRACE" }, D("2026-12-02T00:00:00Z"), false)).toEqual({ status: "GRACE", graceEndsAt: graceEnd(nov.endsAt) });
  });
  it("a renewal already entered: no grace", () => {
    expect(nextState(nov, D("2026-12-01T00:00:00Z"), true)).toBeNull();
  });
  it("SUSPENDED stays (only a new subscription opens it)", () => {
    expect(nextState({ ...nov, status: "SUSPENDED", graceEndsAt: graceEnd(nov.endsAt) }, D("2027-01-01T00:00:00Z"), false)).toBeNull();
  });
});

describe("currentSubscription", () => {
  const dec: SubRow = { id: 2, status: "ACTIVE", startsAt: D("2026-11-30T18:00:00Z"), endsAt: D("2026-12-31T17:59:59.999Z"), graceEndsAt: null };
  it("the newest one that has started; a later one counts as a renewal", () => {
    expect(currentSubscription([nov, dec], D("2026-11-25T00:00:00Z"))).toEqual({ current: nov, hasNext: true });
    expect(currentSubscription([nov, dec], D("2026-12-02T00:00:00Z"))).toEqual({ current: dec, hasNext: false });
  });
  it("cancelled ones don't count; nothing started yet → the upcoming one", () => {
    expect(currentSubscription([{ ...dec, status: "CANCELLED" }, nov], D("2026-11-25T00:00:00Z")).hasNext).toBe(false);
    expect(currentSubscription([dec], D("2026-11-25T00:00:00Z"))).toEqual({ current: dec, hasNext: false });
    expect(currentSubscription([], D("2026-11-25T00:00:00Z")).current).toBeNull();
  });
});

describe("subscriptionAccess", () => {
  it("ok → ending (7 days) → grace → view-only, from the dates even before the job ran", () => {
    expect(subscriptionAccess([nov], D("2026-11-20T06:00:00Z"))).toMatchObject({ phase: "ok", readOnly: false, daysLeft: 10 });
    expect(subscriptionAccess([nov], D("2026-11-22T17:00:00Z"))).toMatchObject({ phase: "ok", daysLeft: 8 }); // 23:00 on the 22nd
    expect(subscriptionAccess([nov], D("2026-11-22T18:30:00Z"))).toMatchObject({ phase: "ending", daysLeft: 7 }); // 00:30 on the 23rd
    expect(subscriptionAccess([nov], D("2026-11-30T17:00:00Z"))).toMatchObject({ phase: "ending", daysLeft: 0 }); // the last day
    expect(subscriptionAccess([nov], D("2026-12-02T06:00:00Z"))).toMatchObject({ phase: "grace", readOnly: false, status: "GRACE", daysLeft: 5 });
    expect(subscriptionAccess([nov], D("2026-12-08T06:00:00Z"))).toMatchObject({ phase: "suspended", readOnly: true, status: "SUSPENDED" });
  });
  it("a renewal entered: no warning, and the new one opens a view-only school", () => {
    const dec: SubRow = { id: 2, status: "ACTIVE", startsAt: D("2026-11-30T18:00:00Z"), endsAt: D("2026-12-31T17:59:59.999Z"), graceEndsAt: null };
    expect(subscriptionAccess([nov, dec], D("2026-11-28T06:00:00Z")).phase).toBe("ok");
    const stopped = { ...nov, status: "SUSPENDED" as const, graceEndsAt: graceEnd(nov.endsAt) };
    const now = D("2026-12-15T06:00:00Z");
    expect(subscriptionAccess([stopped], now).readOnly).toBe(true);
    expect(subscriptionAccess([stopped, { ...dec, startsAt: D("2026-12-14T18:00:00Z"), endsAt: D("2027-01-14T17:59:59.999Z") }], now)).toMatchObject({ phase: "ok", readOnly: false });
  });
  it("no subscription: full access", () => {
    expect(subscriptionAccess([], new Date())).toMatchObject({ phase: "none", readOnly: false });
  });
  it("which reminder", () => {
    expect(reminderDue(subscriptionAccess([nov], D("2026-11-20T06:00:00Z")))).toBeNull();
    expect(reminderDue(subscriptionAccess([nov], D("2026-11-25T06:00:00Z")))).toBe("ending");
    expect(reminderDue(subscriptionAccess([nov], D("2026-12-02T06:00:00Z")))).toBe("grace");
    expect(reminderDue(subscriptionAccess([nov], D("2026-12-09T06:00:00Z")))).toBe("suspended");
  });
});
