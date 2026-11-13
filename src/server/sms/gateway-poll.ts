// Asking the gateway service instead of waiting for it to call us (T5.6). The webhook
// (/api/sms/gateway/[token]) only reaches a server the internet can see — never a developer's
// localhost, and not a server whose webhook was never registered. So every queue run also:
//   syncGatewayDevices   GET /3rdparty/v1/devices → each phone's lastSeen (is it online?), and
//                        which phones the account has (to check the Device IDs typed here)
//   pollGatewayMessages  GET /3rdparty/v1/messages/{id} for messages the phones still hold →
//                        Sent / Delivered / Failed, handled exactly like the webhook's events
// A system job: plain `db`.
import "server-only";
import { db } from "@/lib/db";
import { gatewayAccount } from "./drivers/gateway";
import { handleGatewayEvent } from "./gateway-webhook";

type Fetch = (url: string, init: RequestInit) => Promise<{ status: number; text(): Promise<string> }>;
type Account = { url: string; user: string; pass: string };

async function get(acc: Account, path: string, fetchImpl: Fetch): Promise<{ ok: true; json: unknown } | { ok: false; error: string }> {
  try {
    const res = await fetchImpl(`${acc.url}/3rdparty/v1${path}`, {
      headers: { Accept: "application/json", Authorization: `Basic ${Buffer.from(`${acc.user}:${acc.pass}`).toString("base64")}` },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const text = await res.text();
    if (res.status < 200 || res.status >= 300) return { ok: false, error: `HTTP ${res.status}: ${text.replace(/\s+/g, " ").slice(0, 200)}` };
    return { ok: true, json: JSON.parse(text) as unknown };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 200) : "network" };
  }
}

export type DeviceSync =
  | { ok: true; phones: { id: string; name: string; lastSeen: string | null; known: boolean }[]; updated: number }
  | { ok: false; error: string };

/** Each phone's last sign of life, as the service saw it. */
export async function syncGatewayDevices({ fetchImpl = fetch as Fetch } = {}): Promise<DeviceSync> {
  const acc = await gatewayAccount();
  if (!acc) return { ok: false, error: "account" };
  const r = await get(acc, "/devices", fetchImpl);
  if (!r.ok) return r;
  const list = Array.isArray(r.json) ? (r.json as Record<string, unknown>[]) : [];
  const ours = await db.smsGatewayDevice.findMany({ select: { id: true, externalId: true, lastSeenAt: true } });
  let updated = 0;
  const phones = [];
  for (const d of list) {
    const id = String(d.id ?? "");
    const seen = typeof d.lastSeen === "string" && !Number.isNaN(+new Date(d.lastSeen)) ? new Date(d.lastSeen) : null;
    const mine = ours.find((o) => o.externalId === id);
    phones.push({ id, name: String(d.name ?? ""), lastSeen: seen?.toISOString() ?? null, known: !!mine });
    // only forward: a webhook may already have told us something newer
    if (mine && seen && (!mine.lastSeenAt || seen > mine.lastSeenAt)) {
      await db.smsGatewayDevice.update({ where: { id: mine.id }, data: { lastSeenAt: seen } });
      updated++;
    }
  }
  return { ok: true, phones, updated };
}

/** What happened to the messages the phones hold (oldest first, a few per run). */
export async function pollGatewayMessages(now = new Date(), { fetchImpl = fetch as Fetch, limit = 30 } = {}) {
  const acc = await gatewayAccount();
  if (!acc) return { checked: 0, changed: 0 };
  const held = await db.smsMessage.findMany({
    where: {
      driver: "MOBILE_GATEWAY", externalId: { not: null }, sendAfter: { lt: new Date(now.getTime() - 15_000) },
      // still on the phone; or sent today and maybe delivered since (no report after a day: left SENT)
      OR: [{ status: "SENDING" }, { status: "SENT", sentAt: { gte: new Date(now.getTime() - 24 * 3600_000) } }],
    },
    orderBy: { sendAfter: "asc" },
    take: limit,
    select: { externalId: true, status: true, device: { select: { externalId: true } } },
  });
  let changed = 0;
  for (const m of held) {
    if (!m.externalId || !m.device) continue;
    const r = await get(acc, `/messages/${encodeURIComponent(m.externalId)}`, fetchImpl);
    if (!r.ok) continue;
    const answer = r.json as { state?: string; recipients?: { state?: string; error?: string }[] };
    const state = answer.state ?? answer.recipients?.[0]?.state;
    const envelope = (event: string, payload: Record<string, unknown> = {}) => ({ deviceId: m.device!.externalId, event, payload: { messageId: m.externalId, ...payload } });
    // the phone answered the service, not us: it isn't a sign of life here (alive: false)
    if (state === "Sent" && m.status === "SENDING") {
      if ((await handleGatewayEvent(envelope("sms:sent"), now, { alive: false })) === "sent") changed++;
    } else if (state === "Delivered") {
      if (m.status === "SENDING") await handleGatewayEvent(envelope("sms:sent"), now, { alive: false });
      if ((await handleGatewayEvent(envelope("sms:delivered"), now, { alive: false })) === "delivered") changed++;
    } else if (state === "Failed" && m.status === "SENDING") {
      const reason = answer.recipients?.find((x) => x.error)?.error ?? "failed on the phone";
      if ((await handleGatewayEvent(envelope("sms:failed", { reason }), now, { alive: false })) === "failed") changed++;
    }
  }
  return { checked: held.length, changed };
}
