// The platform's gateway phones and their SIMs (SUPER_ADMIN, /super/sms/devices, T5.7).
// Plain `db`: these rows belong to no school. A phone is added with the deviceId the gateway
// app shows; each SIM slot (1, 2) gets its number, operator, daily limit (190 parts by
// default), per-minute limit and cost. A phone or SIM that never carried an SMS can be removed
// (a typo, a phone added twice); one with SMS history is only switched off, so the history keeps
// which SIM sent what and what it cost.
import "server-only";
import { normalizeBdPhone } from "@/lib/bangla";
import { dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { ONLINE_MS } from "@/server/sms/runner";
import type { DeviceInput, SimInput } from "./sms-device-schema";

type Result = { ok: true } | { ok: false; errors: Record<string, string> };

export async function devicesOverview(now: Date) {
  const since = dhakaDayStart(toDhakaYmd(now));
  const [devices, setting] = await Promise.all([
    db.smsGatewayDevice.findMany({
      orderBy: [{ isActive: "desc" }, { id: "asc" }],
      select: {
        id: true, name: true, externalId: true, lastSeenAt: true, isActive: true,
        sims: { orderBy: { slot: "asc" }, select: { id: true, slot: true, phone: true, operator: true, dailyLimit: true, perMinute: true, costPaisa: true, isActive: true, failStreak: true, pausedUntil: true } },
      },
    }),
    db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } }),
  ]);
  const simIds = devices.flatMap((d) => d.sims.map((s) => s.id));
  const [sent, holding, failedToday] = simIds.length
    ? await Promise.all([
        db.smsMessage.groupBy({ by: ["simId"], where: { simId: { in: simIds }, sentAt: { gte: since } }, _sum: { parts: true }, _count: { _all: true } }),
        db.smsMessage.groupBy({ by: ["simId"], where: { simId: { in: simIds }, status: "SENDING", driver: "MOBILE_GATEWAY" }, _sum: { parts: true } }),
        db.smsMessage.groupBy({ by: ["simId"], where: { simId: { in: simIds }, status: "FAILED", createdAt: { gte: since } }, _count: { _all: true } }),
      ])
    : [[], [], []];
  const list = devices.map((d) => {
    const online = d.isActive && !!d.lastSeenAt && now.getTime() - d.lastSeenAt.getTime() < ONLINE_MS;
    return {
      ...d,
      online,
      sims: d.sims.map((s) => {
        const partsToday = sent.find((x) => x.simId === s.id)?._sum.parts ?? 0;
        const held = holding.find((x) => x.simId === s.id)?._sum.parts ?? 0;
        const resting = !!s.pausedUntil && s.pausedUntil > now;
        return {
          ...s, partsToday, held, messagesToday: sent.find((x) => x.simId === s.id)?._count._all ?? 0, failedToday: failedToday.find((x) => x.simId === s.id)?._count._all ?? 0,
          resting, canSend: online && s.isActive && !resting && partsToday + held < s.dailyLimit,
        };
      }),
    };
  });
  const usable = list.flatMap((d) => d.sims.filter((s) => s.canSend));
  return {
    devices: list,
    alertPhone: setting?.alertPhone ?? null,
    roomToday: usable.reduce((t, s) => t + Math.max(0, s.dailyLimit - s.partsToday - s.held), 0),
    sentToday: list.flatMap((d) => d.sims).reduce((t, s) => t + s.partsToday, 0),
    offline: list.filter((d) => d.isActive && !d.online && d.lastSeenAt).length, // never connected yet ≠ offline
    resting: list.flatMap((d) => d.sims).filter((s) => s.isActive && s.resting).length,
  };
}
export type DevicesOverview = Awaited<ReturnType<typeof devicesOverview>>;

export async function saveDevice(id: number | null, input: DeviceInput, actorId: number): Promise<Result> {
  const clash = await db.smsGatewayDevice.findFirst({ where: { externalId: input.externalId, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (clash) return { ok: false, errors: { externalId: "taken" } };
  const before = id ? await db.smsGatewayDevice.findUnique({ where: { id }, select: { name: true, externalId: true } }) : null;
  if (id && !before) return { ok: false, errors: { form: "notFound" } };
  await db.$transaction(async (tx) => {
    const d = id ? await tx.smsGatewayDevice.update({ where: { id }, data: input }) : await tx.smsGatewayDevice.create({ data: input });
    await audit(tx, { schoolId: null, userId: actorId, action: id ? "UPDATE" : "CREATE", entity: "SmsGatewayDevice", entityId: d.id, before: before ?? undefined, after: input });
  });
  return { ok: true };
}

export async function setDeviceActive(id: number, isActive: boolean, actorId: number) {
  const d = await db.smsGatewayDevice.findUnique({ where: { id }, select: { isActive: true, name: true } });
  if (!d || d.isActive === isActive) return;
  await db.$transaction(async (tx) => {
    await tx.smsGatewayDevice.update({ where: { id }, data: { isActive } });
    await audit(tx, { schoolId: null, userId: actorId, action: isActive ? "ENABLE" : "DISABLE", entity: "SmsGatewayDevice", entityId: id, before: { isActive: d.isActive }, after: { isActive, name: d.name } });
  });
}

export type RemoveResult = { ok: true } | { ok: false; error: "notFound" | "history" };

/** Remove a phone (and its SIMs) that never carried an SMS. */
export async function removeDevice(id: number, actorId: number): Promise<RemoveResult> {
  const d = await db.smsGatewayDevice.findUnique({ where: { id }, select: { name: true, externalId: true, sims: { select: { id: true, slot: true, phone: true } } } });
  if (!d) return { ok: false, error: "notFound" };
  const simIds = d.sims.map((s) => s.id);
  const used = await db.smsMessage.count({ where: { OR: [{ deviceId: id }, ...(simIds.length ? [{ simId: { in: simIds } }] : [])] } });
  if (used) return { ok: false, error: "history" };
  await db.$transaction(async (tx) => {
    await tx.smsGatewaySim.deleteMany({ where: { deviceId: id } });
    await tx.smsGatewayDevice.delete({ where: { id } });
    await audit(tx, { schoolId: null, userId: actorId, action: "DELETE", entity: "SmsGatewayDevice", entityId: id, before: { name: d.name, externalId: d.externalId, sims: d.sims.map((s) => `${s.slot}: ${s.phone}`).join(", ") }, after: {} });
  });
  return { ok: true };
}

/** Remove a SIM that never carried an SMS (its slot can then be given another SIM). */
export async function removeSim(id: number, actorId: number): Promise<RemoveResult> {
  const s = await db.smsGatewaySim.findUnique({ where: { id }, select: { slot: true, phone: true, device: { select: { name: true } } } });
  if (!s) return { ok: false, error: "notFound" };
  if (await db.smsMessage.count({ where: { simId: id } })) return { ok: false, error: "history" };
  await db.$transaction(async (tx) => {
    await tx.smsGatewaySim.delete({ where: { id } });
    await audit(tx, { schoolId: null, userId: actorId, action: "DELETE", entity: "SmsGatewaySim", entityId: id, before: { phone: s.phone, slot: s.slot, device: s.device.name }, after: {} });
  });
  return { ok: true };
}

/** Add or change the SIM in one slot of a phone. */
export async function saveSim(deviceId: number, input: SimInput, actorId: number): Promise<Result> {
  const device = await db.smsGatewayDevice.findUnique({ where: { id: deviceId }, select: { id: true } });
  if (!device) return { ok: false, errors: { form: "notFound" } };
  const phoneClash = await db.smsGatewaySim.findFirst({ where: { phone: input.phone, NOT: { deviceId, slot: input.slot } }, select: { id: true } });
  if (phoneClash) return { ok: false, errors: { phone: "simTaken" } };
  const before = await db.smsGatewaySim.findUnique({ where: { deviceId_slot: { deviceId, slot: input.slot } }, select: { phone: true, operator: true, dailyLimit: true, perMinute: true, costPaisa: true } });
  await db.$transaction(async (tx) => {
    const s = await tx.smsGatewaySim.upsert({ where: { deviceId_slot: { deviceId, slot: input.slot } }, update: input, create: { deviceId, ...input } });
    await audit(tx, { schoolId: null, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "SmsGatewaySim", entityId: s.id, before: before ?? undefined, after: input });
  });
  return { ok: true };
}

export async function setSimActive(id: number, isActive: boolean, actorId: number) {
  const s = await db.smsGatewaySim.findUnique({ where: { id }, select: { isActive: true, phone: true } });
  if (!s || s.isActive === isActive) return;
  await db.$transaction(async (tx) => {
    await tx.smsGatewaySim.update({ where: { id }, data: { isActive } });
    await audit(tx, { schoolId: null, userId: actorId, action: isActive ? "ENABLE" : "DISABLE", entity: "SmsGatewaySim", entityId: id, before: { isActive: s.isActive }, after: { isActive, phone: s.phone } });
  });
}

/** A SIM that rested after failures can be put back to work by hand (after checking it). */
export async function resumeSim(id: number, actorId: number) {
  const s = await db.smsGatewaySim.findUnique({ where: { id }, select: { pausedUntil: true, phone: true } });
  const paused = s?.pausedUntil;
  if (!s || !paused) return;
  await db.$transaction(async (tx) => {
    await tx.smsGatewaySim.update({ where: { id }, data: { pausedUntil: null, failStreak: 0, alertedAt: null } });
    await audit(tx, { schoolId: null, userId: actorId, action: "RESUME", entity: "SmsGatewaySim", entityId: id, before: { pausedUntil: paused.toISOString() }, after: { pausedUntil: null, phone: s.phone } });
  });
}

export async function saveAlertPhone(raw: string, actorId: number): Promise<Result> {
  const phone = raw.trim() ? normalizeBdPhone(raw) : null;
  if (raw.trim() && !phone) return { ok: false, errors: { alertPhone: "phone" } };
  const before = await db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } });
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { id: 1 }, update: { alertPhone: phone }, create: { id: 1, alertPhone: phone } });
    await audit(tx, { schoolId: null, userId: actorId, action: "UPDATE", entity: "SmsAlerts", entityId: 1, before: { alertPhone: before?.alertPhone ?? null }, after: { alertPhone: phone } });
  });
  return { ok: true };
}
