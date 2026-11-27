// npm run test:db — the super admin entering a school (T6.17): a one-time token for an active
// admin who set their password; used once, on that school's site only, within 60 seconds; the
// visit lasts an hour at most and ends with "leave"; only in the platform log.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { impersonationOpen } from "@/server/auth/impersonation-check";
import { endImpersonation, recentImpersonations, redeemImpersonation, startImpersonation } from "./impersonate";

const run = Date.now().toString(36);
let S: number;
let other: number;
let superId: number;
let admin: number;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `im-${run}`, nameBn: "প্রবেশ স্কুল", nameEn: "Enter School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `im2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  superId = (await db.user.create({ data: { email: `im-sa-${run}@x.test`, roles: { create: [{ role: "SUPER_ADMIN" }] } } })).id;
  // a fresh admin who must still change the password can't be used
  await db.user.create({ data: { schoolId: S, email: `fresh-${run}@x.test`, mustChangePassword: true, roles: { create: [{ role: "ADMIN" }] } } });
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.impersonation.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.userRole.deleteMany({ where: { userId: superId } });
  await db.user.delete({ where: { id: superId } });
});

describe("entering a school as the super admin (T6.17)", () => {
  it("needs an active admin who has set their password; a suspended school can't be entered", async () => {
    expect(await startImpersonation(superId, S)).toEqual({ ok: false, error: "noAdmin" });
    admin = (await db.user.create({ data: { schoolId: S, email: `adm-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
    await db.school.update({ where: { id: S }, data: { status: "SUSPENDED" } });
    expect(await startImpersonation(superId, S)).toEqual({ ok: false, error: "notActive" });
    await db.school.update({ where: { id: S }, data: { status: "ACTIVE" } });
    expect(await startImpersonation(superId, 999_999_999)).toEqual({ ok: false, error: "notFound" });
  });

  it("the token: once, on its own school only, within 60 seconds", async () => {
    const t0 = new Date();
    const r = await startImpersonation(superId, S, t0);
    if (!r.ok) throw new Error("no token");
    expect(await redeemImpersonation(r.token, other, t0)).toBeNull(); // another school's site
    expect(await redeemImpersonation(r.token, S, new Date(t0.getTime() + 61_000))).toBeNull(); // too late
    const s = await redeemImpersonation(r.token, S, t0);
    expect(s).toMatchObject({ uid: admin, sch: S, roles: ["ADMIN"], imp: { by: superId } });
    expect(s!.imp!.until - Math.floor(t0.getTime() / 1000)).toBe(3600);
    expect(await redeemImpersonation(r.token, S, t0)).toBeNull(); // used
    expect(await redeemImpersonation(r.token + "x", S, t0)).toBeNull(); // tampered
  });

  it("open until it ends or the hour is over; in the platform log, not the school's audit log", async () => {
    const r = await startImpersonation(superId, S);
    if (!r.ok) throw new Error("no token");
    const s = (await redeemImpersonation(r.token, S))!;
    expect(await impersonationOpen(s.imp!.log, superId, S)).toBe(true);
    expect(await impersonationOpen(s.imp!.log, superId, other)).toBe(false);
    expect(await impersonationOpen(s.imp!.log, superId, S, new Date(Date.now() + 61 * 60_000))).toBe(false);
    await endImpersonation(s.imp!.log);
    expect(await impersonationOpen(s.imp!.log, superId, S)).toBe(false);
    const log = await recentImpersonations(S);
    expect(log.length).toBe(2);
    expect(log[0].endedAt).not.toBeNull();
    expect(await db.auditLog.count({ where: { schoolId: S } })).toBe(0);
  });
});
