import { describe, expect, it } from "vitest";
import { captchaOk, lookupAllowed, marksheetCode, newCaptcha, parseLookup, resultIdFromCode } from "./public-results-rules";

const SECRET = "test-secret";
const now = new Date("2026-12-23T10:00:00Z");
const later = (min: number) => new Date(now.getTime() + min * 60_000);

describe("the small sum", () => {
  it("the right sum passes (Bangla digits too); a wrong one, another school's or a stale one doesn't", () => {
    const c = newCaptcha(7, now, () => 0.5, SECRET); // 5 + 5
    expect([c.a, c.b]).toEqual([5, 5]);
    expect(c.token).not.toContain("10");
    expect(captchaOk(7, c.token, "10", later(1), SECRET)).toBe(true);
    expect(captchaOk(7, c.token, "১০", later(1), SECRET)).toBe(true);
    expect(captchaOk(7, c.token, "9", later(1), SECRET)).toBe(false);
    expect(captchaOk(8, c.token, "10", later(1), SECRET)).toBe(false);
    expect(captchaOk(7, c.token, "10", later(16), SECRET)).toBe(false);
    expect(captchaOk(7, "nonsense", "10", now, SECRET)).toBe(false);
  });
});

describe("the marksheet link", () => {
  it("good for an hour, for its own school and result only", () => {
    const code = marksheetCode(3, 450, now, SECRET);
    expect(resultIdFromCode(3, code, later(59), SECRET)).toBe(450);
    expect(resultIdFromCode(3, code, later(61), SECRET)).toBeNull();
    expect(resultIdFromCode(4, code, now, SECRET)).toBeNull();
    expect(resultIdFromCode(3, code.replace(/^450/, "451"), now, SECRET)).toBeNull();
  });
});

describe("what the visitor typed", () => {
  const ok = { batch: "24", section: "", roll: "১২", dob: "2012-05-01", answer: "7", token: "t" };
  it("reads Bangla digits; the date of birth only when asked for", () => {
    const p = parseLookup(ok, true);
    expect(p.ok && p.input).toEqual({ batchId: 24, sectionId: null, roll: 12, dob: "2012-05-01", answer: "7", token: "t" });
    const q = parseLookup({ ...ok, dob: "" }, false);
    expect(q.ok && q.input.dob).toBeNull();
  });
  it("says which boxes are wrong", () => {
    expect(parseLookup({ ...ok, roll: "x", dob: "1-5-2012", answer: "" }, true)).toEqual({ ok: false, errors: { roll: true, dob: true, answer: true } });
  });
});

describe("how often", () => {
  it("10 searches a minute per address, then wait", () => {
    const key = `test:${Math.random()}`;
    const t0 = now.getTime();
    const tries = Array.from({ length: 11 }, (_, i) => lookupAllowed(key, t0 + i));
    expect(tries.filter(Boolean)).toHaveLength(10);
    expect(lookupAllowed(key, t0 + 61_000)).toBe(true);
  });
});
