// npm test — the website pop-ups' rules (T20): the form, where one stands, which one shows.
import { describe, expect, it } from "vitest";
import { activePopup, activePopups, parsePopupForm, popupHasContent, popupLocalInput, popupState } from "./popup-rules";

const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries({ title: "ভর্তি চলছে", autoCloseSec: "8", isActive: "on", ...v })) f.set(k, x);
  return parsePopupForm(f);
};

describe("parsePopupForm", () => {
  it("a good one: times in Dhaka, empty → null, ticks → booleans", () => {
    const r = form({ body: " আবেদন  করুন \n\n শেষ তারিখ ৩১ ডিসেম্বর ", linkLabel: " আবেদন ", linkUrl: "/admission", startsAt: "2026-12-10T09:00", everyPage: "on" });
    expect(r.success && r.data).toEqual({
      title: "ভর্তি চলছে", body: "আবেদন করুন\nশেষ তারিখ ৩১ ডিসেম্বর", linkLabel: "আবেদন", linkUrl: "/admission",
      startsAt: new Date("2026-12-10T03:00:00Z"), endsAt: null, autoCloseSec: 8, everyPage: true, isActive: true,
    });
    expect(popupLocalInput(new Date("2026-12-10T03:00:00Z"))).toBe("2026-12-10T09:00");
    expect(popupLocalInput(null)).toBe("");
  });
  it("refuses: short title, a link to another site without https, //, a label without a link, the end before the start, an odd closing time", () => {
    const err = (v: Record<string, string>) => {
      const r = form(v);
      return r.success ? [] : r.error.issues.map((i) => i.message);
    };
    expect(err({ title: "x" })).toEqual(["title"]);
    expect(form({ title: "" }).success).toBe(true); // a picture alone: no title needed
    expect(err({ linkUrl: "evil.com" })).toEqual(["linkUrl"]);
    expect(err({ linkUrl: "//evil.com" })).toEqual(["linkUrl"]);
    expect(err({ linkUrl: "javascript:alert(1)" })).toEqual(["linkUrl"]);
    expect(err({ linkLabel: "দেখুন" })).toEqual(["linkMissing"]);
    expect(err({ startsAt: "2026-12-10T09:00", endsAt: "2026-12-10T09:00" })).toEqual(["endsBeforeStart"]);
    expect(err({ autoCloseSec: "7" })).toEqual(["autoCloseSec"]);
    expect(form({ linkUrl: "https://dshe.gov.bd/x" }).success).toBe(true);
    expect(form({ autoCloseSec: "0" }).success).toBe(true);
  });
});

describe("which pop-up shows", () => {
  const now = new Date("2026-12-10T06:00:00Z");
  const p = (id: number, x: Partial<{ isActive: boolean; startsAt: Date | null; endsAt: Date | null; everyPage: boolean }> = {}) => ({ id, isActive: true, startsAt: null, endsAt: null, everyPage: false, ...x });
  it("off, not yet, ended, on", () => {
    expect(popupState(p(1, { isActive: false }), now)).toBe("off");
    expect(popupState(p(1, { startsAt: new Date("2026-12-11T00:00:00Z") }), now)).toBe("scheduled");
    expect(popupState(p(1, { endsAt: now }), now)).toBe("ended");
    expect(popupState(p(1, { startsAt: new Date("2026-12-01T00:00:00Z"), endsAt: new Date("2026-12-31T00:00:00Z") }), now)).toBe("on");
  });
  it("the first showing one in order; other pages only those for every page", () => {
    const rows = [p(1, { isActive: false }), p(2, { endsAt: new Date("2026-12-01T00:00:00Z") }), p(3), p(4, { everyPage: true })];
    expect(activePopup(rows, now, true)?.id).toBe(3);
    expect(activePopup(rows, now, false)?.id).toBe(4);
    expect(activePopup([p(1, { isActive: false })], now, true)).toBeNull();
    expect(activePopups(rows, now, true).map((x) => x.id)).toEqual([3, 4]); // all showing ones, one after another
    expect(activePopups(rows, now, false).map((x) => x.id)).toEqual([4]);
    expect(popupHasContent({ title: "", body: null, imageUrl: null })).toBe(false);
    expect(popupHasContent({ title: "", body: null, imageUrl: "schools/1/site-popup-a.jpg" })).toBe(true);
  });
});
