// GET or POST /api/sms/webhook/<providerKey>?token=<secret> — the bulk-SMS provider's
// delivery reports ("DLR callback URL" in its panel; the full address is shown on /super/sms).
// The secret token in the address is the check: providers can't sign their calls. Any shape
// the provider uses is read (src/server/sms/delivery.ts). Always 200 for a good token, even
// when no message matched, so the provider doesn't keep sending the same report.
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { readDeliveryReports } from "@/server/sms/delivery";
import { handleDeliveryReports } from "@/server/sms/delivery-webhook";

const hash = (s: string) => createHash("sha256").update(s).digest();

async function handle(request: Request, { params }: { params: Promise<{ providerKey: string }> }) {
  const { providerKey } = await params;
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return new Response("Not found", { status: 404 });
  const cfg = await db.smsProviderConfig.findUnique({ where: { dlrToken: token }, select: { id: true, providerKey: true, dlrToken: true } });
  if (!cfg?.dlrToken || cfg.providerKey !== providerKey || !timingSafeEqual(hash(token), hash(cfg.dlrToken))) return new Response("Not found", { status: 404 });
  const body = request.method === "POST" ? await request.text() : "";
  if (body.length > 256_000) return new Response("Too large", { status: 413 });
  const reports = readDeliveryReports(url.searchParams, body, request.headers.get("content-type"));
  const outcome = await handleDeliveryReports(cfg.id, reports);
  return Response.json({ ok: true, reports: reports.length, ...outcome });
}

export { handle as GET, handle as POST };
