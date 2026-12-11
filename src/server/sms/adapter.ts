// The SMS sending interface (US-8.3). Two kinds of driver sit behind it:
//   PROVIDER_API    a Bangladeshi bulk-SMS company's HTTP API — the server PUSHES each message
//                   (one ProviderAdapter per company knows its request and reply format, T5.3)
//   MOBILE_GATEWAY  the platform's Android phones (dual SIM; a SIM that reached its daily limit
//                   hands over to the next) — a phone PULLS queued messages and reports back
//                   (T5.6), so "sending" here only hands the message to a phone
// The queue runner (T5.4) picks the drivers in order (`driverOrder`) and treats them all the
// same way. Both belong to the platform (the super admin), not to a school.
// Pure here: no database, no network; the drivers that talk to the world are in providers/.
import type { SmsDriver as SmsDriverKind, SmsPurpose } from "@prisma/client";

export type { SmsDriverKind };

export type OutgoingSms = { id: number; to: string; body: string; parts: number; purpose: SmsPurpose };

export type SendResult =
  | { ok: true; status: "SENT" | "DELIVERED" | "HANDED_TO_DEVICE"; externalId: string | null }
  | { ok: false; error: string; retry: boolean }; // retry: false = this number / message will never work (try no other driver)

export interface SmsDriver {
  readonly kind: SmsDriverKind;
  /** Can it send right now? (provider configured and switched on; a gateway phone online) */
  ready(): Promise<boolean>;
  send(msg: OutgoingSms): Promise<SendResult>;
}

// ── One provider company's HTTP format (T5.3) ─────────────────────────────────

export type ProviderConfig = { apiUrl: string | null; apiKey: string; senderId: string | null; isMasking: boolean; successText: string | null };
export type HttpRequest = { url: string; method: "GET" | "POST"; headers: Record<string, string>; body?: string };

export interface ProviderAdapter {
  readonly key: string; // stored in SmsProviderConfig.providerKey
  readonly name: string; // shown in settings
  readonly defaultUrl: string;
  /** The request that sends one message. Pure: easy to test without the network. */
  buildRequest(cfg: ProviderConfig, msg: OutgoingSms): HttpRequest;
  /** Read the company's reply. */
  parseResponse(status: number, text: string, cfg: ProviderConfig): SendResult;
}

// ── Which driver, in which order ──────────────────────────────────────────────
// Set once for the whole platform (PlatformSetting, on /super/sms). Every message costs the
// school one credit per part, whichever way it goes: the platform's profit is the credit price
// minus what sending really cost (provider price or SIM package), stored per message.

export type RoutingSettings = { primary: SmsDriverKind; otp: SmsDriverKind; fallback: boolean };
const OTHER: Record<SmsDriverKind, SmsDriverKind> = { PROVIDER_API: "MOBILE_GATEWAY", MOBILE_GATEWAY: "PROVIDER_API" };

/** These can't wait: when no SIM can send them now, they go by the provider (if fallback is on). */
export const URGENT_PURPOSES: readonly SmsPurpose[] = ["OTP", "ABSENT", "RECEIPT", "RESULT", "SYSTEM", "STAFF", "LEAVE", "ATTENDANCE"];
export const isUrgent = (p: SmsPurpose) => URGENT_PURPOSES.includes(p);

/**
 * The drivers to try for one message: OTPs use the OTP driver, everything else the primary.
 * Then the other driver, if fallback is on — except that non-urgent messages (due reminders,
 * bulk, notices) never leave the phones for the paid provider: they wait for tomorrow's SIM limits.
 */
export function driverOrder(s: RoutingSettings, purpose: SmsPurpose): SmsDriverKind[] {
  const first = purpose === "OTP" ? s.otp : s.primary;
  if (!s.fallback) return [first];
  if (first === "MOBILE_GATEWAY" && !isUrgent(purpose)) return [first];
  return [first, OTHER[first]];
}

/** Credits: one per SMS part, whichever way it goes. */
export const creditsFor = (parts: number) => parts;

/** After this many failed attempts a message is FAILED for good. */
export const MAX_ATTEMPTS = 3;
/** Wait before the next attempt: 1, 5, then 15 minutes. */
export const retryDelayMinutes = (attempts: number) => [1, 5, 15][Math.min(Math.max(attempts, 1), 3) - 1];
