// npm run test:db — gateway phones and SIMs (T5.7) and the health alerts. Platform rows: the
// test adds its own and removes them, and puts the alert number back.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { runGatewayHealth } from "@/server/sms/gateway-health";
import { parseDeviceForm, parseSimForm } from "./sms-device-schema";
import { devicesOverview, removeDevice, removeSim, resumeSim, saveAlertPhone, saveDevice, saveSim } from "./sms-devices";

const run = Date.now().toString(36);
let actor: number;
let kept: { alertPhone: string | null } | null = null;
const now = new Date();
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const mine = () => db.smsGatewayDevice.findMany({ where: { externalId: { startsWith: `t-${run}` } }, include: { sims: true }, orderBy: { id: "asc" } });

beforeAll(async () => {
  actor = (await db.user.create({ data: { email: `dev-${run}@x.test` } })).id;
  kept = await db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } });
  // other phones (from manual testing) must not get in the way of the alert checks
  await db.smsGatewayDevice.updateMany({ where: { NOT: { externalId: { startsWith: `t-${run}` } } }, data: { alertedAt: now } });
});

let school: number | null = null;
afterAll(async () => {
  const ids = (await mine()).map((d) => d.id);
  if (school) {
    await db.smsMessage.deleteMany({ where: { schoolId: school } });
    await db.school.delete({ where: { id: school } });
  }
  await db.smsGatewaySim.deleteMany({ where: { deviceId: { in: ids } } });
  await db.smsGatewayDevice.deleteMany({ where: { id: { in: ids } } });
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.platformSetting.updateMany({ where: { id: 1 }, data: { alertPhone: kept?.alertPhone ?? null } });
  await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("gateway phones and SIMs", () => {
  it("phones: deviceId once; SIMs: operator from the number, one number in one slot", async () => {
    const p = parseDeviceForm(form({ name: "Phone 1", externalId: `t-${run}-a` }));
    if (!p.ok) throw new Error("form");
    expect(await saveDevice(null, p.data, actor)).toEqual({ ok: true });
    expect(await saveDevice(null, p.data, actor)).toEqual({ ok: false, errors: { externalId: "taken" } });
    expect(parseDeviceForm(form({ name: "", externalId: "a b" }))).toEqual({ ok: false, errors: { name: "required", externalId: "deviceId" } });
    const [d] = await mine();
    const sim = parseSimForm(form({ slot: "1", phone: "+880 1712-000001", operator: "", dailyLimit: "১৯০", perMinute: "10", cost: "0.10" }));
    expect(sim).toMatchObject({ ok: true, data: { dailyLimit: 190 } }); // Bangla digits are fine
    const s1 = parseSimForm(form({ slot: "1", phone: "+880 1712-000001", operator: "", dailyLimit: "190", perMinute: "10", cost: "0.10" }));
    if (!s1.ok) throw new Error("form");
    expect(s1.data).toMatchObject({ phone: "01712000001", operator: "GP", costPaisa: 10 });
    expect(await saveSim(d.id, s1.data, actor)).toEqual({ ok: true });
    const s2 = parseSimForm(form({ slot: "2", phone: "01712000001", operator: "", dailyLimit: "190", perMinute: "10", cost: "0.10" }));
    if (!s2.ok) throw new Error("form");
    expect(await saveSim(d.id, s2.data, actor)).toEqual({ ok: false, errors: { phone: "simTaken" } });
    const s3 = parseSimForm(form({ slot: "2", phone: "01812000002", operator: "", dailyLimit: "150", perMinute: "5", cost: "0.12" }));
    if (!s3.ok) throw new Error("form");
    await saveSim(d.id, s3.data, actor);
    expect((await mine())[0].sims.map((s) => [s.slot, s.operator, s.dailyLimit])).toEqual([[1, "GP", 190], [2, "ROBI", 150]]);
  });

  it("overview: online, today's parts, room", async () => {
    const [d] = await mine();
    await db.smsGatewayDevice.update({ where: { id: d.id }, data: { lastSeenAt: now } });
    const o = await devicesOverview(now);
    const mineO = o.devices.find((x) => x.id === d.id)!;
    expect([mineO.online, mineO.sims.map((s) => [s.partsToday, s.canSend])]).toEqual([true, [[0, true], [0, true]]]);
    expect(o.roomToday).toBeGreaterThanOrEqual(340);
  });

  it("health: one alert per problem, by the provider, to the alert number; cleared when fixed", async () => {
    const [d] = await mine();
    const sent: string[] = [];
    const send = async (m: { to: string; body: string }) => {
      sent.push(`${m.to}: ${m.body}`);
      return { ok: true as const, status: "SENT" as const, externalId: null, providerConfigId: null, costPaisa: 0 };
    };
    await db.smsGatewayDevice.update({ where: { id: d.id }, data: { lastSeenAt: new Date(now.getTime() - 20 * 60_000) } });
    await db.smsGatewaySim.update({ where: { deviceId_slot: { deviceId: d.id, slot: 2 } }, data: { pausedUntil: new Date(now.getTime() + 30 * 60_000) } });
    await saveAlertPhone("", actor);
    expect(await runGatewayHealth(now, { send })).toMatchObject({ offline: 1, resting: 1, alerted: false });
    expect(await saveAlertPhone("123", actor)).toEqual({ ok: false, errors: { alertPhone: "phone" } });
    await saveAlertPhone("01911000000", actor);
    expect(await runGatewayHealth(now, { send })).toMatchObject({ offline: 1, resting: 1, alerted: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("01911000000: SMS গেটওয়ে সতর্কতা:");
    expect(sent[0]).toContain("Phone 1");
    expect(sent[0]).toContain("01812000002");
    expect(await runGatewayHealth(now, { send })).toMatchObject({ offline: 0, resting: 0 }); // already told
    expect(sent).toHaveLength(1);
    // fixed: the phone is back, the SIM back to work → the alerts are forgotten
    await db.smsGatewayDevice.update({ where: { id: d.id }, data: { lastSeenAt: now } });
    const sim = (await mine())[0].sims.find((s) => s.slot === 2)!;
    await resumeSim(sim.id, actor);
    const r = await runGatewayHealth(now, { send });
    expect(r.cleared).toBeGreaterThanOrEqual(1);
    expect((await mine())[0].alertedAt).toBeNull();
  });

  it("remove: a phone or SIM without SMS history goes; one with history is only switched off", async () => {
    const add = async (externalId: string, phone: string) => {
      expect(await saveDevice(null, { name: externalId, externalId }, actor)).toEqual({ ok: true });
      const d = await db.smsGatewayDevice.findUniqueOrThrow({ where: { externalId } });
      const p = parseSimForm(form({ slot: "1", phone, operator: "", dailyLimit: "190", perMinute: "10", cost: "0.10" }));
      if (!p.ok) throw new Error("sim");
      expect(await saveSim(d.id, p.data, actor)).toEqual({ ok: true });
      return db.smsGatewayDevice.findUniqueOrThrow({ where: { id: d.id }, include: { sims: true } });
    };
    const typo = await add(`t-${run}-typo`, "01799000901");
    const used = await add(`t-${run}-used`, "01799000902");
    school = (await db.school.create({ data: { code: `dev-${run}`, nameBn: "D", nameEn: "D", levels: ["SECONDARY"] } })).id;
    await db.smsMessage.create({ data: { schoolId: school, to: "01700000000", body: "x", purpose: "NOTICE", driver: "MOBILE_GATEWAY", deviceId: used.id, simId: used.sims[0].id, status: "SENT" } });

    expect(await removeSim(typo.sims[0].id, actor)).toEqual({ ok: true });
    expect(await removeDevice(typo.id, actor)).toEqual({ ok: true });
    expect(await db.smsGatewayDevice.findUnique({ where: { id: typo.id } })).toBeNull();
    expect(await removeDevice(typo.id, actor)).toEqual({ ok: false, error: "notFound" });
    expect(await removeSim(used.sims[0].id, actor)).toEqual({ ok: false, error: "history" });
    expect(await removeDevice(used.id, actor)).toEqual({ ok: false, error: "history" });
    expect(await db.smsGatewaySim.count({ where: { deviceId: used.id } })).toBe(1);
    const log = await db.auditLog.findFirstOrThrow({ where: { userId: actor, action: "DELETE", entity: "SmsGatewayDevice", entityId: String(typo.id) } });
    expect(log.before).toMatchObject({ externalId: `t-${run}-typo` });
  });
});
