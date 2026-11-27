import { describe, expect, it } from "vitest";
import bn from "../../../messages/bn.json";
import en from "../../../messages/en.json";
import { NOTIFICATION_KINDS, nextOff, offGroups, PORTAL_GROUPS, STAFF_GROUPS, wants } from "./notification-kinds";

describe("notification kinds (T14.2)", () => {
  // "leave.requested" is kept nested ({ leave: { requested } }): next-intl reads a "." as nesting
  // and refuses keys that contain one.
  const flat = (o: Record<string, Record<string, string>>) => Object.entries(o).flatMap(([a, inner]) => Object.keys(inner).map((b) => `${a}.${b}`)).sort();

  it("every kind has its words in Bangla and English, and no message is left without a kind", () => {
    const kinds = Object.keys(NOTIFICATION_KINDS).sort();
    expect(flat(bn.notifications.kinds)).toEqual(kinds);
    expect(flat(en.notifications.kinds)).toEqual(kinds);
  });

  it("no message key anywhere has a \".\" in it (next-intl refuses those)", () => {
    const dotted = (o: unknown, path: string): string[] =>
      o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => [...(k.includes(".") ? [`${path}/${k}`] : []), ...dotted(v, `${path}/${k}`)]) : [];
    expect(dotted(bn, "bn")).toEqual([]);
    expect(dotted(en, "en")).toEqual([]);
  });
});

describe("one's own switches (T14.6)", () => {
  it("reads only known groups; the school's group can't be switched off", () => {
    expect(offGroups(null)).toEqual([]);
    expect(offGroups("money")).toEqual([]);
    expect(offGroups(["money", "money", "nope", 3, "school"])).toEqual(["money"]);
    expect(wants(["notice"], "notice.published")).toBe(false);
    expect(wants(["notice"], "leave.requested")).toBe(true);
    expect(wants(["school"], "sms.lowCredit")).toBe(true);
  });

  it("saving one panel keeps the other panel's choices", () => {
    expect(nextOff([], STAFF_GROUPS, ["work", "own", "notice"])).toEqual(["money"]);
    // staff and guardian: the portal's "result" off stays when the staff page is saved
    expect(nextOff(["result", "money"], STAFF_GROUPS, ["work", "own", "money", "notice"])).toEqual(["result"]);
    expect(nextOff(["work"], PORTAL_GROUPS, ["attendance", "result", "own", "notice", "x"])).toEqual(["work", "money"]);
  });

  it("every group a page shows has its words", () => {
    for (const g of new Set([...STAFF_GROUPS, ...PORTAL_GROUPS])) {
      for (const m of [bn, en]) {
        expect(m.notifications.prefs.groups[g]).toBeTruthy();
        expect(m.notifications.prefs.groupHints[g]).toBeTruthy();
      }
    }
  });
});
