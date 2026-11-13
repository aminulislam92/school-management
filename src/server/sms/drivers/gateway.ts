// The gateway driver: the platform's Android phones running "SMS Gateway for Android"
// (open source, Apache-2.0, https://sms-gate.app). We send each message to the gateway service
// (its cloud, https://api.sms-gate.app, or our own copy of its server) with the phone's
// deviceId and the SIM to use; the phone sends it, and the service reports back to our
// webhook (/api/sms/gateway/[token]): sms:sent, sms:delivered, sms:failed, system:ping.
//   ttl   a message the phone hasn't sent within TTL_SECONDS is dropped by the phone, so the
//         runner can safely send it another way afterwards (never twice)
import "server-only";
import { db } from "@/lib/db";
import { open } from "@/server/crypto/secret-box";
import { gatewayBase } from "@/server/super/sms-schema";
import type { OutgoingSms, SendResult } from "../adapter";

export const TTL_SECONDS = 15 * 60;
type Fetch = (url: string, init: RequestInit) => Promise<{ status: number; text(): Promise<string> }>;

export async function gatewayAccount() {
  const s = await db.platformSetting.findUnique({ where: { id: 1 }, select: { gatewayUrl: true, gatewayUser: true, gatewayPassEnc: true } });
  if (!s?.gatewayUser || !s.gatewayPassEnc) return null;
  try {
    return { url: gatewayBase(s.gatewayUrl), user: s.gatewayUser, pass: open(s.gatewayPassEnc) };
  } catch {
    return null; // SECRET_BOX_KEY changed: the password has to be saved again
  }
}

export async function sendViaGateway(msg: OutgoingSms, phone: { externalId: string; slot: number }, { fetchImpl = fetch as Fetch } = {}): Promise<SendResult> {
  const acc = await gatewayAccount();
  if (!acc) return { ok: false, error: "the gateway account is not set up", retry: true };
  const body = JSON.stringify({
    textMessage: { text: msg.body },
    phoneNumbers: [`+88${msg.to}`],
    deviceId: phone.externalId,
    simNumber: phone.slot,
    ttl: TTL_SECONDS,
  });
  try {
    const res = await fetchImpl(`${acc.url}/3rdparty/v1/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Basic ${Buffer.from(`${acc.user}:${acc.pass}`).toString("base64")}` },
      body,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const text = await res.text();
    const short = text.replace(/\s+/g, " ").slice(0, 300);
    if (res.status >= 200 && res.status < 300) {
      let id: string | null = null;
      try {
        id = String((JSON.parse(text) as { id?: unknown }).id ?? "") || null;
      } catch {
        /* no JSON */
      }
      if (!id) return { ok: false, error: `gateway reply without an id: ${short}`, retry: true };
      return { ok: true, status: "HANDED_TO_DEVICE", externalId: id };
    }
    // 429 = the phone's own limit; 5xx = the service; 401/403 = wrong account: all can go another way later
    return { ok: false, error: `gateway HTTP ${res.status}: ${short}`, retry: true };
  } catch (e) {
    return { ok: false, error: `gateway network: ${e instanceof Error ? e.name : "error"}`, retry: true };
  }
}
