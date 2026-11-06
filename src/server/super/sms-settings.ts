// The platform's SMS settings (SUPER_ADMIN, /super/sms): the bulk-SMS provider account every
// school's messages go through, how messages are routed (phones first? OTP by which way?
// fall back?), and a test SMS. Plain `db`: these rows belong to no school.
// The API key is stored only encrypted (secret-box); the page shows its last four characters.
import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { normalizeBdPhone } from "@/lib/bangla";
import { audit } from "@/server/audit";
import { lastFour, seal } from "@/server/crypto/secret-box";
import { sendViaProvider } from "@/server/sms/drivers/provider-api";
import { smsParts } from "@/server/sms/parts";
import { checkTemplate } from "@/server/sms/providers/generic-http";
import { smsRouting } from "@/server/sms/routing";
import type { GatewayInput, ProviderInput, RoutingInput } from "./sms-schema";

export async function smsSettings() {
  const [provider, routing, devices, sims, gateway] = await Promise.all([
    db.smsProviderConfig.findFirst({ where: { isActive: true }, orderBy: { id: "desc" }, select: { id: true, providerKey: true, apiUrl: true, apiKeyLast4: true, senderId: true, isMasking: true, successText: true, costPaisa: true, dlrToken: true, updatedAt: true } }),
    smsRouting(),
    db.smsGatewayDevice.count({ where: { isActive: true } }),
    db.smsGatewaySim.count({ where: { isActive: true } }),
    db.platformSetting.findUnique({ where: { id: 1 }, select: { gatewayUrl: true, gatewayUser: true, gatewayPassEnc: true, webhookKeyEnc: true, webhookToken: true } }),
  ]);
  return {
    provider, routing, devices, sims,
    gateway: {
      url: gateway?.gatewayUrl ?? "https://api.sms-gate.app",
      user: gateway?.gatewayUser ?? null,
      hasPassword: !!gateway?.gatewayPassEnc,
      hasSigningKey: !!gateway?.webhookKeyEnc,
      webhookToken: gateway?.webhookToken ?? null,
    },
  };
}

const describe = (p: { providerKey: string; apiUrl: string | null; apiKeyLast4: string | null; senderId: string | null; isMasking: boolean; successText: string | null; costPaisa: number } | null) =>
  p && { provider: p.providerKey, apiUrl: p.apiUrl?.replace(/[?&].*$/, "…") ?? null, key: p.apiKeyLast4 ? `••••${p.apiKeyLast4}` : null, senderId: p.senderId, masking: p.isMasking, successText: p.successText, costPaisa: p.costPaisa };

export async function saveProvider(input: ProviderInput, actorId: number): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const current = await db.smsProviderConfig.findFirst({ where: { isActive: true }, orderBy: { id: "desc" } });
  const errors: Record<string, string> = {};
  if (input.providerKey === "generic-http") {
    if (!input.apiUrl) errors.apiUrl = "required";
    else {
      const c = checkTemplate(input.apiUrl);
      if (!c.ok) errors.apiUrl = c.error;
    }
    if (!input.apiKey && !(current?.providerKey === "generic-http" && current.apiKeyLast4)) errors.apiKey = "required";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const keyData = input.apiKey ? { apiKeyEnc: seal(input.apiKey), apiKeyLast4: lastFour(input.apiKey) } : input.providerKey === "dev-log" && !current ? { apiKeyEnc: "", apiKeyLast4: null } : {};
  const data = { providerKey: input.providerKey, apiUrl: input.apiUrl, senderId: input.senderId, isMasking: input.isMasking, successText: input.successText, costPaisa: input.costPaisa, ...keyData, ...(current?.dlrToken ? {} : { dlrToken: randomBytes(24).toString("base64url") }) };
  // dlrToken: the secret in the delivery-report address (T5.5), made once and kept
  await db.$transaction(async (tx) => {
    const saved = current
      ? await tx.smsProviderConfig.update({ where: { id: current.id }, data })
      : await tx.smsProviderConfig.create({ data: { apiKeyEnc: "", ...data } });
    await tx.smsProviderConfig.updateMany({ where: { id: { not: saved.id }, isActive: true }, data: { isActive: false } });
    await audit(tx, { schoolId: null, userId: actorId, action: current ? "UPDATE" : "CREATE", entity: "SmsProvider", entityId: saved.id, before: describe(current) ?? undefined, after: describe(saved) ?? undefined });
  });
  return { ok: true };
}

export async function saveRouting(input: RoutingInput, actorId: number) {
  const before = await smsRouting();
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({
      where: { id: 1 },
      update: { primarySmsDriver: input.primary, otpSmsDriver: input.otp, smsFallback: input.fallback },
      create: { id: 1, primarySmsDriver: input.primary, otpSmsDriver: input.otp, smsFallback: input.fallback },
    });
    await audit(tx, { schoolId: null, userId: actorId, action: "UPDATE", entity: "SmsRouting", entityId: 1, before, after: input });
  });
}

/** Send one SMS now through the provider (not the queue), to check the account works. */
export async function sendTestSms(rawTo: string, rawBody: string, actorId: number) {
  const to = normalizeBdPhone(rawTo);
  const body = rawBody.trim();
  if (!to) return { ok: false as const, error: "phone" };
  if (!body) return { ok: false as const, error: "body" };
  const parts = smsParts(body).parts;
  if (parts > 3) return { ok: false as const, error: "long" };
  const r = await sendViaProvider({ id: 0, to, body, parts, purpose: "SYSTEM" });
  await audit(db, { schoolId: null, userId: actorId, action: "TEST_SMS", entity: "SmsProvider", entityId: r.providerConfigId ?? 0, after: { to, parts, ok: r.ok, error: r.ok ? null : r.error } });
  return r.ok ? { ok: true as const, parts } : { ok: false as const, error: "send", detail: r.error };
}

/** The gateway service account the phones are signed in to; makes the webhook address the first time. */
export async function saveGateway(input: GatewayInput, actorId: number): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const now = await db.platformSetting.findUnique({ where: { id: 1 }, select: { gatewayUrl: true, gatewayUser: true, gatewayPassEnc: true, webhookKeyEnc: true, webhookToken: true } });
  const errors: Record<string, string> = {};
  if (!input.user) errors.gatewayUser = "required";
  if (!input.password && !now?.gatewayPassEnc) errors.gatewayPassword = "required";
  if (!input.signingKey && !now?.webhookKeyEnc) errors.signingKey = "required";
  if (Object.keys(errors).length) return { ok: false, errors };
  const data = {
    gatewayUrl: input.url,
    gatewayUser: input.user,
    ...(input.password ? { gatewayPassEnc: seal(input.password) } : {}),
    ...(input.signingKey ? { webhookKeyEnc: seal(input.signingKey) } : {}),
    ...(now?.webhookToken ? {} : { webhookToken: randomBytes(24).toString("base64url") }),
  };
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
    await audit(tx, {
      schoolId: null, userId: actorId, action: "UPDATE", entity: "SmsGateway", entityId: 1,
      before: { url: now?.gatewayUrl ?? null, user: now?.gatewayUser ?? null },
      after: { url: input.url, user: input.user, password: input.password ? "changed" : "kept", signingKey: input.signingKey ? "changed" : "kept" },
    });
  });
  return { ok: true };
}
