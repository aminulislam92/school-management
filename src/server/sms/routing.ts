// The platform's SMS routing (one row, PlatformSetting id 1), with the defaults when the super
// admin hasn't saved anything yet: phones first, OTPs by the provider, fallback on.
import "server-only";
import { db } from "@/lib/db";
import type { RoutingSettings } from "./adapter";

export const DEFAULT_ROUTING: RoutingSettings = { primary: "MOBILE_GATEWAY", otp: "PROVIDER_API", fallback: true };

export async function smsRouting(): Promise<RoutingSettings> {
  const s = await db.platformSetting.findUnique({ where: { id: 1 }, select: { primarySmsDriver: true, otpSmsDriver: true, smsFallback: true } });
  return s ? { primary: s.primarySmsDriver, otp: s.otpSmsDriver, fallback: s.smsFallback } : DEFAULT_ROUTING;
}
