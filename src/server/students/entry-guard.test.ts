import { describe, expect, it } from "vitest";
import { checkPhoneProof, cleanCode, hashEntryCode, makePhoneProof, oddName, parsePerDevice, PROOF_MINUTES, suspectFrom } from "./entry-guard";

const S = "test-secret";
const now = new Date("2026-12-31T06:00:00Z");

describe("oddName", () => {
  it("lets real names through", () => {
    for (const n of ["মোঃ রহিম উদ্দিন", "MD. RAHIM UDDIN", "আয়েশা", "Jui", "O'Neil Ahmed"]) expect(oddName(n), n).toBe(false);
  });
  it("catches rubbish", () => {
    for (const n of ["ab", "ক", "Rahim 2", "রহিম৫", "aaaaa", "কককক", "asdfgh", "test student", "xxx"]) expect(oddName(n), n).toBe(true);
  });
});

describe("the mobile code", () => {
  it("hashes a code to its school, form and number", () => {
    const h = hashEntryCode(1, 2, "01711111111", "123456", S);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashEntryCode(1, 3, "01711111111", "123456", S)).not.toBe(h);
    expect(hashEntryCode(1, 2, "01711111112", "123456", S)).not.toBe(h);
  });
  it("a proof is good for its school and number for an hour", () => {
    const p = makePhoneProof(1, "01711111111", now, S);
    expect(checkPhoneProof(1, "01711111111", p, now, S)).toBe(true);
    expect(checkPhoneProof(1, "01711111111", p, new Date(now.getTime() + (PROOF_MINUTES - 1) * 60_000), S)).toBe(true);
    expect(checkPhoneProof(1, "01711111111", p, new Date(now.getTime() + (PROOF_MINUTES + 1) * 60_000), S)).toBe(false);
    expect(checkPhoneProof(2, "01711111111", p, now, S)).toBe(false);
    expect(checkPhoneProof(1, "01711111112", p, now, S)).toBe(false);
    expect(checkPhoneProof(1, "01711111111", p, now, "other")).toBe(false);
    expect(checkPhoneProof(1, "01711111111", "", now, S)).toBe(false);
    const [until, mac] = p.split(".");
    expect(checkPhoneProof(1, "01711111111", `${Number(until) + 3600_000}.${mac}`, now, S)).toBe(false); // a later time: the signature no longer fits
  });
  it("reads Bangla digits", () => {
    expect(cleanCode(" ১২৩ ৪৫৬ ")).toBe("123456");
  });
});

describe("a class's limit per phone (T28.11)", () => {
  it("reads the office's number", () => {
    expect(parsePerDevice("40")).toBe(40);
    expect(parsePerDevice(" ৪০ ")).toBe(40);
    for (const bad of ["0", "201", "", "abc", "4.5", "-3"]) expect(parsePerDevice(bad), bad).toBeNull();
  });
  it("flags many from one phone as before at the default, past the class's own limit when raised", () => {
    expect(suspectFrom(5)).toBe(3);
    expect(suspectFrom(2)).toBe(3);
    expect(suspectFrom(40)).toBe(40);
  });
});
