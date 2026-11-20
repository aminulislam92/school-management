import { describe, expect, it } from "vitest";
import { cleanAppNo, parseQuotaForm, quotaSeats, readQuotas } from "./quota-schema";

describe("quota settings (T10.5)", () => {
  it("read back, in a fixed order, the bad ones dropped", () => {
    expect(readQuotas({ list: [{ kind: "DISABLED", mode: "SEATS", value: 2 }, { kind: "CATCHMENT", mode: "PERCENT", value: 40 }, { kind: "X", mode: "SEATS", value: 1 }, { kind: "SIBLING", mode: "PERCENT", value: 0 }], twins: true }))
      .toEqual({ list: [{ kind: "CATCHMENT", mode: "PERCENT", value: 40 }, { kind: "DISABLED", mode: "SEATS", value: 2 }], twins: true });
    expect(readQuotas(null)).toEqual({ list: [], twins: false });
  });

  it("seats per class: percent rounded down, never more than the seats in all", () => {
    const rules = readQuotas({ list: [{ kind: "CATCHMENT", mode: "PERCENT", value: 40 }, { kind: "FREEDOM_FIGHTER", mode: "PERCENT", value: 5 }, { kind: "DISABLED", mode: "SEATS", value: 2 }] });
    expect(quotaSeats(55, rules)).toEqual([{ kind: "CATCHMENT", seats: 22 }, { kind: "FREEDOM_FIGHTER", seats: 2 }, { kind: "DISABLED", seats: 2 }]);
    expect(quotaSeats(10, rules)).toEqual([{ kind: "CATCHMENT", seats: 4 }, { kind: "FREEDOM_FIGHTER", seats: 0 }, { kind: "DISABLED", seats: 2 }]);
    expect(quotaSeats(1, readQuotas({ list: [{ kind: "DISABLED", mode: "SEATS", value: 3 }] }))).toEqual([{ kind: "DISABLED", seats: 1 }]);
  });

  it("the form: on boxes, Bangla digits, over 100% refused", () => {
    const f = new FormData();
    f.set("on_CATCHMENT", "on"); f.set("mode_CATCHMENT", "PERCENT"); f.set("value_CATCHMENT", "৪০");
    f.set("on_DISABLED", "on"); f.set("mode_DISABLED", "SEATS"); f.set("value_DISABLED", "2");
    f.set("value_SIBLING", "10"); // not ticked
    f.set("twins", "on");
    expect(parseQuotaForm(f)).toEqual({ ok: true, data: { list: [{ kind: "CATCHMENT", mode: "PERCENT", value: 40 }, { kind: "DISABLED", mode: "SEATS", value: 2 }], twins: true } });
    f.set("on_FREEDOM_FIGHTER", "on"); f.set("value_FREEDOM_FIGHTER", "70");
    expect(parseQuotaForm(f)).toMatchObject({ ok: false, errors: { form: "over100" } });
    expect(cleanAppNo(" ২০২৭-০০১২ ")).toBe("2027-0012");
    expect(cleanAppNo("<b>")).toBeNull();
  });
});
