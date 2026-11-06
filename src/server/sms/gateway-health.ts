// Watching the gateway phones (T5.7), run every 5 minutes by /api/cron/gateway-health:
//   a phone silent for 10+ minutes (no ping, no report)  → "offline"
//   a SIM resting after failures in a row (maybe blocked) → "resting"
// One SMS to the super admin's alert number (PlatformSetting.alertPhone) per new problem —
// through the PROVIDER, since the phones may be the broken part. Marked as alerted only when it
// went out; cleared once the phone is back / the SIM works again, so the next problem alerts
// again. Without an alert number nothing is sent (the dashboard still shows it).
import "server-only";
import { createTranslator } from "next-intl";
import bn from "../../../messages/bn.json";
import { db } from "@/lib/db";
import { sendViaProvider, type ProviderSend } from "./drivers/provider-api";
import { smsParts } from "./parts";
import { ONLINE_MS } from "./runner";

export const OFFLINE_ALERT_MS = 10 * 60_000;
type Send = (m: { id: number; to: string; body: string; parts: number; purpose: "SYSTEM" }) => Promise<ProviderSend>;

export async function runGatewayHealth(now = new Date(), { send = ((m) => sendViaProvider(m)) as Send } = {}) {
  // back to normal → forget the old alert
  const cleared =
    (await db.smsGatewayDevice.updateMany({ where: { alertedAt: { not: null }, lastSeenAt: { gte: new Date(now.getTime() - ONLINE_MS) } }, data: { alertedAt: null } })).count +
    (await db.smsGatewaySim.updateMany({ where: { alertedAt: { not: null }, OR: [{ pausedUntil: null }, { pausedUntil: { lte: now } }] }, data: { alertedAt: null } })).count;

  const [offline, resting, setting] = await Promise.all([
    db.smsGatewayDevice.findMany({ where: { isActive: true, alertedAt: null, lastSeenAt: { lt: new Date(now.getTime() - OFFLINE_ALERT_MS) } }, select: { id: true, name: true } }),
    db.smsGatewaySim.findMany({ where: { isActive: true, alertedAt: null, pausedUntil: { gt: now }, device: { isActive: true } }, select: { id: true, phone: true, device: { select: { name: true } } } }),
    db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } }),
  ]);
  if (offline.length + resting.length === 0) return { offline: 0, resting: 0, alerted: false, cleared };
  if (!setting?.alertPhone) return { offline: offline.length, resting: resting.length, alerted: false, cleared };

  // Always Bangla, outside any request (a scheduled job has no visitor and no cookie).
  const t = createTranslator({ locale: "bn", messages: bn, namespace: "gatewayAlerts" });
  const lines = [
    offline.length ? t("offline", { phones: offline.map((d) => d.name).join(", ") }) : null,
    resting.length ? t("resting", { sims: resting.map((s) => `${s.phone} (${s.device.name})`).join(", ") }) : null,
  ].filter(Boolean);
  const body = `${t("title")} ${lines.join(" ")}`.slice(0, 300);
  const r = await send({ id: 0, to: setting.alertPhone, body, parts: smsParts(body).parts, purpose: "SYSTEM" });
  if (r.ok) {
    await db.smsGatewayDevice.updateMany({ where: { id: { in: offline.map((d) => d.id) } }, data: { alertedAt: now } });
    await db.smsGatewaySim.updateMany({ where: { id: { in: resting.map((s) => s.id) } }, data: { alertedAt: now } });
  }
  return { offline: offline.length, resting: resting.length, alerted: r.ok, cleared };
}
