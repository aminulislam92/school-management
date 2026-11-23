// Which mail server sends the platform's emails (password reset codes): the super admin's
// setting on /super/settings (T6.13) when there is one, else .env SMTP_*. No database here,
// so it can be tested (the stored row is read in smtp-settings.ts).
import { secureFor, type SmtpSecurity } from "./smtp-schema";

export type SmtpConfig = {
  host: string;
  port: number;
  /** TLS from the start (port 465); otherwise STARTTLS when the server offers it */
  secure: boolean;
  auth: { user: string; pass: string } | null;
  from: { name: string; address: string };
  source: "db" | "env";
};

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** From .env; off (null) until SMTP_HOST and a sender address are set. */
export function smtpConfig(env: Record<string, string | undefined> = process.env): SmtpConfig | null {
  const host = env.SMTP_HOST?.trim();
  if (!host) return null;
  const port = Number(env.SMTP_PORT?.trim() || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const user = env.SMTP_USER?.trim() ?? "";
  const pass = env.SMTP_PASS ?? "";
  const address = (env.SMTP_FROM?.trim() || user).toLowerCase();
  if (!EMAIL.test(address)) return null;
  const secure = env.SMTP_SECURE?.trim() ? env.SMTP_SECURE.trim() === "true" : port === 465;
  return { host, port, secure, auth: user && pass ? { user, pass } : null, from: { name: env.SMTP_FROM_NAME?.trim() ?? "", address }, source: "env" };
}

export type StoredSmtp = { smtpHost: string | null; smtpPort: number | null; smtpSecurity: string | null; smtpUser: string | null; smtpFrom: string | null; smtpFromName: string | null };

/** From the saved setting with its password already opened; null when nothing is saved. */
export function storedConfig(row: StoredSmtp | null, password: string | null): SmtpConfig | null {
  if (!row?.smtpHost || !row.smtpPort || !row.smtpFrom) return null;
  const security = (["auto", "tls", "starttls"].includes(row.smtpSecurity ?? "") ? row.smtpSecurity : "auto") as SmtpSecurity;
  const user = row.smtpUser ?? "";
  return { host: row.smtpHost, port: row.smtpPort, secure: secureFor(security, row.smtpPort), auth: user && password ? { user, pass: password } : null, from: { name: row.smtpFromName ?? "", address: row.smtpFrom }, source: "db" };
}
