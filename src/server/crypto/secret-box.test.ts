import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { lastFour, open, seal, SecretBoxError } from "./secret-box";

const key = randomBytes(32).toString("base64");

describe("secret box", () => {
  it("seals and opens; the same secret seals differently every time", () => {
    const a = seal("api-key-১২৩-xyz", key);
    const b = seal("api-key-১২৩-xyz", key);
    expect(a).not.toBe(b);
    expect(a.startsWith("v1:")).toBe(true);
    expect(a).not.toContain("api-key");
    expect(open(a, key)).toBe("api-key-১২৩-xyz");
  });

  it("a wrong key or a changed value is refused", () => {
    const a = seal("secret", key);
    expect(() => open(a, randomBytes(32).toString("base64"))).toThrow(SecretBoxError);
    const bytes = Buffer.from(a.slice(3), "base64");
    bytes[bytes.length - 1] ^= 1;
    expect(() => open(`v1:${bytes.toString("base64")}`, key)).toThrow(SecretBoxError);
    expect(() => open("plain", key)).toThrow(SecretBoxError);
  });

  it("needs a 32-byte key", () => {
    expect(() => seal("x", "")).toThrow(SecretBoxError);
    expect(() => seal("x", Buffer.alloc(16).toString("base64"))).toThrow(SecretBoxError);
  });

  it("last four", () => {
    expect(lastFour(" abcdefgh1234 ")).toBe("1234");
  });
});
