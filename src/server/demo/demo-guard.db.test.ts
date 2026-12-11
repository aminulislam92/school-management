// npm run test:db — a demo school (T22.2): its SMS go to the log as cancelled (no credits, never
// sent, also ones queued before it became a demo); no online payment account; no password change,
// no reset code, no own domain. The normal school next to it works as before.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { sslStore } from "@/server/admission/gateway-accounts";
import { changePassword } from "@/server/auth/change-password";
import { hashPassword } from "@/server/auth/password";
import { requestPasswordReset } from "@/server/auth/password-reset";
import { forSchool } from "@/server/db/school-db";
import { enqueueSms } from "@/server/sms/queue";
import { runSmsQueue } from "@/server/sms/runner";
import { setCustomDomain } from "@/server/super/custom-domain";
import { isDemoSchool, isDemoSchoolId } from "./demo-guard";

const run = Date.now().toString(36);
let D: number; // demo
let N: number; // normal
let demoUser: number;

beforeAll(async () => {
  const make = async (code: string, isDemo: boolean) => {
    const s = await db.school.create({ data: { code, nameBn: code, nameEn: code, levels: [], isDemo } });
    await db.schoolSetting.create({ data: { schoolId: s.id, smsCreditBalance: 50, weeklyHolidays: ["FRI"] } });
    await db.admissionPaySetting.create({ data: { schoolId: s.id, sslEnabled: true, feeSslEnabled: true, sslStoreId: "store", sslStorePass: null } });
    return s.id;
  };
  D = await make(`dg-${run}`, true);
  N = await make(`ng-${run}`, false);
  demoUser = (await db.user.create({ data: { schoolId: D, email: `dg-${run}@x.test`, phone: "01711999001", passwordHash: await hashPassword("demo12345") } })).id;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: { in: [D, N] } };
  await db.smsMessage.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
  await db.passwordReset.deleteMany({ where: { userId: demoUser } });
  await db.auditLog.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.admissionPaySetting.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.deleteMany({ where: { id: { in: [D, N] } } });
});

describe("a demo school (T22.2)", () => {
  it("knows it is one; the main site never is", async () => {
    expect(await isDemoSchool(forSchool(D))).toBe(true);
    expect(await isDemoSchool(forSchool(N))).toBe(false);
    expect(await isDemoSchoolId(null)).toBe(false);
  });

  it("SMS: in the log as cancelled, no credits; queued before: cancelled by the runner; the normal school queues", async () => {
    const r = await enqueueSms(forSchool(D), D, [{ to: "01711000001", body: "ডেমো বার্তা" }], "BULK");
    expect(r).toMatchObject({ ok: true, queued: 1, credits: 0 });
    expect(await db.smsMessage.findMany({ where: { schoolId: D }, select: { status: true, error: true, credits: true } })).toEqual([{ status: "CANCELLED", error: "demo", credits: 0 }]);
    expect((await db.schoolSetting.findUniqueOrThrow({ where: { schoolId: D } })).smsCreditBalance).toBe(50);

    expect(await enqueueSms(forSchool(N), N, [{ to: "01711000001", body: "আসল বার্তা" }], "BULK")).toMatchObject({ ok: true, queued: 1, credits: 1 });
    // one that was queued before the school became a demo
    const old = await db.smsMessage.create({ data: { schoolId: D, to: "8801711000002", body: "আগের", parts: 1, credits: 1, purpose: "BULK" } });
    let sent = 0;
    await runSmsQueue(new Date(), { send: async () => { sent++; return { ok: false, error: "test", retry: true, providerConfigId: null, costPaisa: null }; }, sendToPhone: async () => ({ ok: false, error: "test", retry: true }), only: [old.id] });
    expect(sent).toBe(0);
    expect((await db.smsMessage.findUniqueOrThrow({ where: { id: old.id } })).status).toBe("CANCELLED");
  });

  it("no online payment account, no password change, no reset code, no own domain", async () => {
    expect(await sslStore(forSchool(D), "fees")).toBeNull();
    expect(await changePassword({ userId: demoUser, schoolId: D, current: "demo12345", next: "another123", confirm: "another123" })).toEqual({ ok: false, problem: "demo" });
    await requestPasswordReset({ identifier: "01711999001", schoolId: D }, { deliver: async () => { throw new Error("must not send"); } });
    expect(await db.passwordReset.count({ where: { userId: demoUser } })).toBe(0);
    expect(await setCustomDomain(D, `dg-${run}.edu.bd`, demoUser)).toEqual({ ok: false, error: "demo" });
    expect(await setCustomDomain(D, "", demoUser)).toMatchObject({ ok: true });
  });
});
