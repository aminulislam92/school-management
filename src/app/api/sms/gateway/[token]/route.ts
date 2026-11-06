// POST /api/sms/gateway/<token> — the gateway service ("SMS Gateway for Android") reports what
// the phones did: sms:sent, sms:delivered, sms:failed, system:ping. Register this address for
// each of those events in the service (shown on /super/sms). Two checks: the secret token in
// the address, and the HMAC signature with the signing key (src/server/sms/gateway-webhook.ts).
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { open } from "@/server/crypto/secret-box";
import { handleGatewayEvent, validSignature } from "@/server/sms/gateway-webhook";

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await db.platformSetting.findUnique({ where: { id: 1 }, select: { webhookToken: true, webhookKeyEnc: true } });
  if (!s?.webhookToken || !s.webhookKeyEnc || !same(token, s.webhookToken)) return new Response("Not found", { status: 404 });
  const raw = await request.text();
  if (raw.length > 64_000) return new Response("Too large", { status: 413 });
  let key: string;
  try {
    key = open(s.webhookKeyEnc);
  } catch {
    return new Response("Signing key unreadable", { status: 500 });
  }
  if (!validSignature(raw, request.headers.get("x-timestamp"), request.headers.get("x-signature"), key)) return new Response("Bad signature", { status: 401 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const outcome = await handleGatewayEvent(body as Parameters<typeof handleGatewayEvent>[0]);
  return Response.json({ ok: true, outcome });
}
