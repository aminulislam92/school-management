// Sending one email through the SMTP server set in .env (smtp-config.ts). Returns false when email
// is off or the server refused; the reason goes to the server log, never the password.
import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { type SmtpConfig, smtpConfig } from "./smtp-config";

let cached: { key: string; transport: Transporter } | null = null;

function transportFor(c: SmtpConfig) {
  const key = JSON.stringify([c.host, c.port, c.secure, c.auth?.user, c.auth?.pass]);
  if (cached?.key !== key) {
    cached = { key, transport: nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: c.auth ?? undefined, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000 }) };
  }
  return cached.transport;
}

export const emailEnabled = () => smtpConfig() !== null;

export async function sendEmail(input: { to: string; subject: string; text: string; fromName?: string }): Promise<boolean> {
  const c = smtpConfig();
  if (!c) return false;
  try {
    await transportFor(c).sendMail({
      from: { name: input.fromName || c.from.name || c.from.address, address: c.from.address },
      to: input.to,
      subject: input.subject,
      text: input.text,
    });
    return true;
  } catch (e) {
    console.warn(`[email] could not send to ${input.to}: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}
