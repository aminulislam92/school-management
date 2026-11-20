// npm run test:db — asking the gateway service ourselves (no webhook needed): the phones'
// last sign of life, and what happened to the messages they hold. The service is faked.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { seal } from "@/server/crypto/secret-box";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { pollGatewayMessages, syncGatewayDevices } from "./gateway-poll";

process.env.SECRET_BOX_KEY ||= randomBytes(32).toString("base64");
const run = Date.now().toString(36);
const ext = `poll-${run}`;
let kept: Awaited<ReturnType<typeof db.platformSetting.findUnique>> = null;
let S: number;
let actor: number;
let planId: number;
let deviceId: number;
let simId: number;
const now = new Date("2026-11-13T05:00:00Z");

/** The service, faked: the paths asked, with the account's Basic auth checked. */
function service(answers: Record<string, unknown>) {
  const asked: string[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    asked.push(url);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("U1:pw").toString("base64")}`);
    const path = url.replace("https://api.example.test/3rdparty/v1", "");
    return { status: path in answers ? 200 : 404, text: async () => JSON.stringify(answers[path] ?? { message: "not found" }) };
  };
  return { fetchImpl, asked };
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `POLL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 10, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `poll-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `poll-${run}`, nameBn: "পোল", nameEn: "Poll School", eiin: "", board: "", levels: ["PRIMARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `poll-${run}@school.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  kept = await db.platformSetting.findUnique({ where: { id: 1 } });
  // saved as the app shows it, with the API path: the base address is used
  const account = { gatewayUrl: "https://api.example.test/3rdparty/v1", gatewayUser: "U1", gatewayPassEnc: seal("pw") };
  await db.platformSetting.upsert({ where: { id: 1 }, update: account, create: { id: 1, ...account } });
  deviceId = (await db.smsGatewayDevice.create({ data: { name: "Test phone", externalId: ext } })).id;
  simId = (await db.smsGatewaySim.create({ data: { deviceId, slot: 1, phone: "01700000002", operator: "GP", dailyLimit: 100, costPaisa: 10 } })).id;
}, 60_000);

afterAll(async () => {
  await db.smsMessage.deleteMany({ where: { schoolId: S } });
  await db.smsGatewaySim.deleteMany({ where: { deviceId } });
  await db.smsGatewayDevice.delete({ where: { id: deviceId } });
  if (kept) await db.platformSetting.update({ where: { id: 1 }, data: { gatewayUrl: kept.gatewayUrl, gatewayUser: kept.gatewayUser, gatewayPassEnc: kept.gatewayPassEnc } });
  else await db.platformSetting.deleteMany({ where: { id: 1 } });
  const where = { schoolId: S };
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.smsTemplate.deleteMany({ where });
  await db.leaveType.deleteMany({ where });
  await db.feeType.deleteMany({ where });
  await db.group.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("asking the gateway service", () => {
  it("the phones: ours gets its last sign of life; others are listed, not added", async () => {
    const seen = "2026-11-13T04:58:00Z";
    const s = service({ "/devices": [{ id: ext, name: "INFINIX", lastSeen: seen }, { id: "SOMEONEELSE", name: "Other", lastSeen: null }] });
    const r = await syncGatewayDevices({ fetchImpl: s.fetchImpl });
    expect(r).toEqual({ ok: true, updated: 1, phones: [{ id: ext, name: "INFINIX", lastSeen: new Date(seen).toISOString(), known: true }, { id: "SOMEONEELSE", name: "Other", lastSeen: null, known: false }] });
    expect(s.asked).toEqual(["https://api.example.test/3rdparty/v1/devices"]);
    expect((await db.smsGatewayDevice.findUniqueOrThrow({ where: { id: deviceId } })).lastSeenAt?.toISOString()).toBe(new Date(seen).toISOString());
    // never backwards
    await syncGatewayDevices({ fetchImpl: service({ "/devices": [{ id: ext, lastSeen: "2026-11-01T00:00:00Z" }] }).fetchImpl });
    expect((await db.smsGatewayDevice.findUniqueOrThrow({ where: { id: deviceId } })).lastSeenAt?.toISOString()).toBe(new Date(seen).toISOString());
    // a wrong account says why
    expect(await syncGatewayDevices({ fetchImpl: service({}).fetchImpl })).toMatchObject({ ok: false, error: expect.stringContaining("HTTP 404") });
  });

  it("the messages the phones hold: sent, delivered, failed — as if the webhook had said it", async () => {
    const held = (externalId: string, to: string) =>
      db.smsMessage.create({ data: { schoolId: S, to, body: "x", parts: 1, purpose: "SYSTEM", status: "SENDING", driver: "MOBILE_GATEWAY", deviceId, simId, externalId, attempts: 3, sendAfter: new Date(now.getTime() - 60_000) } });
    const a = await held(`m1-${run}`, "01711111111");
    const b = await held(`m2-${run}`, "01722222222");
    const c = await held(`m3-${run}`, "01733333333");
    const before = (await db.smsGatewayDevice.findUniqueOrThrow({ where: { id: deviceId } })).lastSeenAt;
    const s = service({
      [`/messages/m1-${run}`]: { id: `m1-${run}`, state: "Sent", recipients: [{ phoneNumber: "+8801711111111", state: "Sent" }] },
      [`/messages/m2-${run}`]: { id: `m2-${run}`, state: "Delivered", recipients: [{ phoneNumber: "+8801722222222", state: "Delivered" }] },
      [`/messages/m3-${run}`]: { id: `m3-${run}`, state: "Failed", recipients: [{ phoneNumber: "+8801733333333", state: "Failed", error: "RESULT_ERROR_NO_SERVICE" }] },
    });
    expect(await pollGatewayMessages(now, { fetchImpl: s.fetchImpl })).toEqual({ checked: 3, changed: 3 });
    const st = async (id: number) => db.smsMessage.findUniqueOrThrow({ where: { id }, select: { status: true, costPaisa: true, error: true } });
    expect(await st(a.id)).toMatchObject({ status: "SENT", costPaisa: 10 });
    expect((await st(b.id)).status).toBe("DELIVERED");
    expect(await st(c.id)).toMatchObject({ status: "FAILED", error: "RESULT_ERROR_NO_SERVICE" }); // 3 tries already
    // asking isn't a sign of life from the phone
    expect((await db.smsGatewayDevice.findUniqueOrThrow({ where: { id: deviceId } })).lastSeenAt).toEqual(before);
  });
});
