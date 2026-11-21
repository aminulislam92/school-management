import { describe, expect, it } from "vitest";
import { cancelReason, certificateCounterKey, formatCertificateNumber, parseRegisterParams } from "./certificate-schema";

describe("certificate rules (T13.1)", () => {
  it("numbers and counters per kind and year", () => {
    expect([formatCertificateNumber("TC", 2026, 12), formatCertificateNumber("EXP", 2027, 10000)]).toEqual(["TC/2026/0012", "EXP/2027/10000"]);
    expect([certificateCounterKey("TC", 2026), certificateCounterKey("STAFF_EXPERIENCE", 2026)]).toEqual(["certtc:2026", "certstaffexperience:2026"]);
  });
  it("a reason: at least 3 letters (a Bangla vowel sign isn't one), spaces tidied", () => {
    expect([cancelReason(" ভুল "), cancelReason("না"), cancelReason("ab")]).toEqual([null, null, null]);
    expect([cancelReason("আবার"), cancelReason("  নামের   বানান ভুল "), cancelReason("abc")]).toEqual(["আবার", "নামের বানান ভুল", "abc"]);
    expect(cancelReason("ক".repeat(301))).toBeNull();
  });
  it("the register's filters", () => {
    expect(parseRegisterParams({ kind: "TC", year: "2026", status: "CANCELLED", q: "  রাকিব ", page: "3" })).toEqual({ kind: "TC", year: 2026, status: "CANCELLED", q: "রাকিব", page: 3 });
    expect(parseRegisterParams({ kind: ["STUDYING", "TC"], year: "abc" })).toMatchObject({ kind: "STUDYING", year: null });
  });
});
