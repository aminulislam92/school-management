// npm run test:db — the super admin's own profile (T6.14): name and mobile; a new email only after
// the password and a code sent to it; the old address told; other devices logged out.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/server/auth/password";
import { confirmEmailChange, logoutOtherDevices, requestEmailChange, saveSuperProfile, superProfile } from "./profile";

const run = Date.now().toString(36);
const PASS = "Super-pass-2026";
const oldEmail = `sa-${run}@x.test`;
const newEmail = `sa-new-${run}@x.test`;
let me: number;
let other: number;
const sent: { to: string; code: string }[] = [];
const send = async (to: string, code: string) => {
  sent.push({ to, code });
  return true;
};
const told: string[] = [];
const tellOld = async (o: string) => void told.push(o);

beforeAll(async () => {
  me = (await db.user.create({ data: { email: oldEmail, passwordHash: await hashPassword(PASS), roles: { create: [{ role: "SUPER_ADMIN" }] } } })).id;
  other = (await db.user.create({ data: { email: `taken-${run}@x.test` } })).id;
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { userId: me } });
  await db.user.deleteMany({ where: { id: { in: [me, other] } } });
  await db.$disconnect();
});

describe("the super admin's profile", () => {
  it("name and mobile saved and logged; a wrong mobile refused", async () => {
    expect(await saveSuperProfile(me, { displayName: "  আমিনুল   ইসলাম ", phone: "০১৭১১-০০০০০১" })).toEqual({ ok: true });
    expect(await superProfile(me)).toMatchObject({ displayName: "আমিনুল ইসলাম", phone: "01711000001" });
    expect(await saveSuperProfile(me, { displayName: "x", phone: "123" })).toEqual({ ok: false, error: "phone" });
    expect(await saveSuperProfile(me, { displayName: "<b>", phone: "" })).toEqual({ ok: false, error: "displayName" });
    expect(await db.auditLog.count({ where: { userId: me, entity: "User" } })).toBe(1);
  });

  it("a new email: wrong password, same, taken, not an email — refused, no code sent", async () => {
    expect(await requestEmailChange(me, { password: "nope", newEmail }, { send })).toEqual({ ok: false, error: "password" });
    expect(await requestEmailChange(me, { password: PASS, newEmail: oldEmail.toUpperCase() }, { send })).toEqual({ ok: false, error: "same" });
    expect(await requestEmailChange(me, { password: PASS, newEmail: `taken-${run}@x.test` }, { send })).toEqual({ ok: false, error: "taken" });
    expect(await requestEmailChange(me, { password: PASS, newEmail: "nope" }, { send })).toEqual({ ok: false, error: "email" });
    expect(sent).toEqual([]);
  });

  it("the code to the new address; a wrong code counted; the right one changes the email and tells the old address", async () => {
    const r = await requestEmailChange(me, { password: PASS, newEmail: ` ${newEmail.toUpperCase()} ` }, { send });
    expect(r).toMatchObject({ ok: true });
    expect(sent.at(-1)?.to).toBe(newEmail);
    expect((await db.emailChangeCode.findFirstOrThrow({ where: { userId: me } })).codeHash).not.toContain(sent.at(-1)!.code);
    expect(await confirmEmailChange(me, "000000", { tellOld })).toEqual({ ok: false, error: "invalid" });
    expect(await db.user.findUniqueOrThrow({ where: { id: me }, select: { email: true } })).toEqual({ email: oldEmail }); // not yet
    const code = sent.at(-1)!.code.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]); // Bangla digits too
    expect(await confirmEmailChange(me, code, { tellOld })).toEqual({ ok: true, email: newEmail });
    expect(await db.user.findUniqueOrThrow({ where: { id: me }, select: { email: true } })).toEqual({ email: newEmail });
    expect(told).toEqual([oldEmail]);
    expect(await confirmEmailChange(me, sent.at(-1)!.code, { tellOld })).toEqual({ ok: false, error: "invalid" }); // once
  });

  it("an expired code doesn't work; three codes an hour", async () => {
    const t0 = new Date();
    await requestEmailChange(me, { password: PASS, newEmail: `third-${run}@x.test` }, { send, now: t0 });
    expect(await confirmEmailChange(me, sent.at(-1)!.code, { tellOld, now: new Date(t0.getTime() + 61 * 60_000) })).toEqual({ ok: false, error: "invalid" });
    // the third code this hour (one in the test before, this one, one more) — then no more
    expect(await requestEmailChange(me, { password: PASS, newEmail: `fourth-${run}@x.test` }, { send, now: t0 })).toMatchObject({ ok: true });
    expect(await requestEmailChange(me, { password: PASS, newEmail: `fifth-${run}@x.test` }, { send, now: t0 })).toEqual({ ok: false, error: "tooMany" });
  });

  it("log out other devices: the version goes up (old cookies stop working)", async () => {
    const before = (await db.user.findUniqueOrThrow({ where: { id: me } })).sessionVersion;
    expect(await logoutOtherDevices(me)).toBe(before + 1);
  });
});
