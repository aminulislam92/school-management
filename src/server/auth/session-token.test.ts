import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { secretKey, signSession, verifySession } from "./session-token";

const key = secretKey("test-secret-that-is-long-enough-1234567890");
const otherKey = secretKey("another-secret-that-is-long-enough-0987654321");

describe("session token", () => {
  it("round-trips the payload", async () => {
    const token = await signSession({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 0 }, key);
    expect(await verifySession(token, key)).toEqual({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 0 });
  });

  it("keeps sch = null for the super admin", async () => {
    const token = await signSession({ uid: 1, sch: null, roles: ["SUPER_ADMIN"], ver: 0 }, key);
    expect((await verifySession(token, key))?.sch).toBeNull();
  });

  it("T6.17 the super admin inside a school: who and until when, the cookie ends then", async () => {
    const until = Math.floor(Date.now() / 1000) + 3600;
    const token = await signSession({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 3, imp: { by: 1, log: 9, until } }, key);
    expect(await verifySession(token, key)).toEqual({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 3, imp: { by: 1, log: 9, until } });
    const late = await signSession({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 3, imp: { by: 1, log: 9, until: Math.floor(Date.now() / 1000) - 5 } }, key);
    expect(await verifySession(late, key)).toBeNull();
    const bad = await new SignJWT({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 0, imp: { by: "1" } }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(key);
    expect(await verifySession(bad, key)).toBeNull();
    const noSchool = await new SignJWT({ uid: 5, sch: null, roles: ["ADMIN"], ver: 0, imp: { by: 1, log: 2, until } }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(key);
    expect(await verifySession(noSchool, key)).toBeNull();
  });

  it("rejects a token signed with another secret", async () => {
    const token = await signSession({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 0 }, otherKey);
    expect(await verifySession(token, key)).toBeNull();
  });

  it("rejects a tampered token", async () => {
    const token = await signSession({ uid: 5, sch: 2, roles: ["TEACHER"], ver: 0 }, key);
    const [h, , s] = token.split(".");
    const fakeBody = Buffer.from(JSON.stringify({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 0 })).toString("base64url");
    expect(await verifySession(`${h}.${fakeBody}.${s}`, key)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const token = await new SignJWT({ uid: 5, sch: 2, roles: ["ADMIN"], ver: 0 })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(key);
    expect(await verifySession(token, key)).toBeNull();
  });

  it("rejects an old token without a version", async () => {
    const token = await new SignJWT({ uid: 5, sch: 2, roles: ["ADMIN"] })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(key);
    expect(await verifySession(token, key)).toBeNull();
  });

  it("rejects missing or garbage tokens", async () => {
    expect(await verifySession(undefined, key)).toBeNull();
    expect(await verifySession("not-a-token", key)).toBeNull();
  });

  it("refuses a short secret", () => {
    expect(() => secretKey("short")).toThrow(/AUTH_SECRET/);
  });
});
