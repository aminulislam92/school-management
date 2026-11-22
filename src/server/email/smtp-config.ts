// Which mail server sends the platform's emails (password reset codes), from .env — no database,
// so it can be tested. Off (null) until SMTP_HOST and a sender address are set.
export type SmtpConfig = {
  host: string;
  port: number;
  /** TLS from the start (port 465); otherwise STARTTLS when the server offers it */
  secure: boolean;
  auth: { user: string; pass: string } | null;
  from: { name: string; address: string };
};

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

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
  return { host, port, secure, auth: user && pass ? { user, pass } : null, from: { name: env.SMTP_FROM_NAME?.trim() ?? "", address } };
}
