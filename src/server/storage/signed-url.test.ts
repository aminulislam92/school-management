import { describe, expect, it } from "vitest";
import { checkFileSignature, expiryFor, signedFileUrl } from "./signed-url";

const SECRET = "x".repeat(40);
const OTHER = "y".repeat(40);
const KEY = "schools/12/students/7-ab12cd.jpg";
const at = (iso: string) => new Date(iso).getTime();

function parts(url: string) {
  const u = new URL(url, "http://demo.localhost");
  return { path: u.pathname, exp: u.searchParams.get("exp"), sig: u.searchParams.get("sig") };
}

describe("signed file addresses", () => {
  it("points at the file with an expiry and a signature", () => {
    const { path, exp, sig } = parts(signedFileUrl(KEY, at("2026-11-01T05:20:00Z"), SECRET)!);
    expect(path).toBe(`/api/files/${KEY}`);
    expect(Number(exp)).toBe(at("2026-11-01T07:00:00Z") / 1000);
    expect(sig).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(signedFileUrl(null, Date.now(), SECRET)).toBeNull();
  });

  it("the same address for a whole hour (so the browser can cache the photo)", () => {
    const a = signedFileUrl(KEY, at("2026-11-01T05:00:00Z"), SECRET);
    expect(signedFileUrl(KEY, at("2026-11-01T05:59:59Z"), SECRET)).toBe(a);
    expect(signedFileUrl(KEY, at("2026-11-01T06:00:00Z"), SECRET)).not.toBe(a);
    // Always valid for at least an hour, at most two.
    for (const t of ["2026-11-01T05:00:00Z", "2026-11-01T05:59:59Z"]) {
      const left = expiryFor(at(t)) - at(t) / 1000;
      expect(left).toBeGreaterThan(3600);
      expect(left).toBeLessThanOrEqual(7200);
    }
  });

  it("accepts its own address until it expires", () => {
    const now = at("2026-11-01T05:20:00Z");
    const { exp, sig } = parts(signedFileUrl(KEY, now, SECRET)!);
    expect(checkFileSignature(KEY, exp, sig, now, SECRET)).toBe(100 * 60);
    expect(checkFileSignature(KEY, exp, sig, at("2026-11-01T06:59:59Z"), SECRET)).toBe(1);
    expect(checkFileSignature(KEY, exp, sig, at("2026-11-01T07:00:00Z"), SECRET)).toBeNull();
  });

  it("refuses a changed key, expiry or signature, and another secret", () => {
    const now = at("2026-11-01T05:20:00Z");
    const { exp, sig } = parts(signedFileUrl(KEY, now, SECRET)!);
    expect(checkFileSignature("schools/12/students/8-ab12cd.jpg", exp, sig, now, SECRET)).toBeNull(); // another student's photo
    expect(checkFileSignature(KEY, String(Number(exp) + 3600), sig, now, SECRET)).toBeNull(); // stretched expiry
    expect(checkFileSignature(KEY, exp, sig!.slice(0, -1) + (sig!.endsWith("A") ? "B" : "A"), now, SECRET)).toBeNull();
    expect(checkFileSignature(KEY, exp, sig, now, OTHER)).toBeNull();
    expect(checkFileSignature(KEY, null, sig, now, SECRET)).toBeNull();
    expect(checkFileSignature(KEY, exp, null, now, SECRET)).toBeNull();
    expect(checkFileSignature(KEY, "1e12", sig, now, SECRET)).toBeNull();
  });

  it("refuses an expiry more than two hours ahead, even when it is signed", () => {
    const now = at("2026-11-01T05:20:00Z");
    const later = expiryFor(at("2026-12-01T00:00:00Z"));
    const { sig } = parts(signedFileUrl(KEY, at("2026-11-30T23:00:00Z"), SECRET)!);
    expect(checkFileSignature(KEY, String(later), sig, now, SECRET)).toBeNull();
  });

  it("needs a real secret", () => {
    expect(() => signedFileUrl(KEY, Date.now(), "short")).toThrow(/AUTH_SECRET/);
  });
});
