// Sending one email through the mail server in use (smtp-settings.ts: the super admin's, else
// .env). A failure is logged and reported by kind, never with the password. In production a
// server whose name points into this machine or its private network is refused (the saved host
// was checked by name; this catches a name that resolves there).
import "server-only";
import { lookup } from "node:dns/promises";
import nodemailer, { type Transporter } from "nodemailer";
import type { SmtpConfig } from "./smtp-config";
import { isPrivateIp } from "./smtp-schema";
import { activeSmtp } from "./smtp-settings";

let cached: { key: string; transport: Transporter } | null = null;

function transportFor(c: SmtpConfig) {
  const key = JSON.stringify([c.host, c.port, c.secure, c.auth?.user, c.auth?.pass]);
  if (cached?.key !== key) {
    cached?.transport.close();
    cached = { key, transport: nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: c.auth ?? undefined, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000 }) };
  }
  return cached.transport;
}

export const emailEnabled = async () => (await activeSmtp()) !== null;

export type SendFailure = "off" | "auth" | "connect" | "refused" | "blocked" | "other";
export type SendResult = { ok: true } | { ok: false; reason: SendFailure };

/** What kind of failure, from nodemailer's error (its text may carry the server's words: not shown). */
function failureOf(e: unknown): SendFailure {
  const err = e as { code?: string; responseCode?: number };
  if (err?.code === "EAUTH") return "auth";
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ECONNREFUSED", "ENOTFOUND", "ETLS"].includes(err?.code ?? "")) return "connect";
  if (typeof err?.responseCode === "number" && err.responseCode >= 500) return "refused";
  return "other";
}

async function pointsInside(host: string) {
  if (process.env.NODE_ENV !== "production") return false;
  try {
    const all = await lookup(host, { all: true });
    return all.some((a) => isPrivateIp(a.address));
  } catch {
    return false; // can't resolve: the connection will say so
  }
}

export async function trySendEmail(input: { to: string; subject: string; text: string; fromName?: string }, config?: SmtpConfig | null): Promise<SendResult> {
  const c = config === undefined ? await activeSmtp() : config;
  if (!c) return { ok: false, reason: "off" };
  if (await pointsInside(c.host)) {
    console.warn(`[email] refused: ${c.host} points into this server's own network`);
    return { ok: false, reason: "blocked" };
  }
  try {
    await transportFor(c).sendMail({
      from: { name: input.fromName || c.from.name || c.from.address, address: c.from.address },
      to: input.to,
      subject: input.subject,
      text: input.text,
    });
    return { ok: true };
  } catch (e) {
    const reason = failureOf(e);
    const code = (e as { code?: string; responseCode?: number })?.code ?? (e as { responseCode?: number })?.responseCode ?? "?";
    console.warn(`[email] could not send to ${input.to} via ${c.host}:${c.port} (${c.source}): ${reason} [${code}]`);
    return { ok: false, reason };
  }
}

export async function sendEmail(input: { to: string; subject: string; text: string; fromName?: string }): Promise<boolean> {
  return (await trySendEmail(input)).ok;
}
