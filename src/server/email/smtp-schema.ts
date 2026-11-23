// The mail server form on /super/settings (T6.13), no database here so the form and the tests
// import it. A host must be a real name on the internet: not this server or its private network
// (the form must not be a way to reach what runs inside), except while developing. No line
// breaks anywhere (nothing can be slipped into an email's headers).
export const SMTP_SECURITY = ["auto", "tls", "starttls"] as const;
export type SmtpSecurity = (typeof SMTP_SECURITY)[number];
export const SMTP_NAME_MAX = 60;

export type SmtpInput = {
  host: string;
  port: number;
  security: SmtpSecurity;
  user: string;
  /** null = keep the saved one */
  password: string | null;
  from: string;
  fromName: string;
};
export type SmtpField = "host" | "port" | "security" | "user" | "password" | "from" | "fromName";

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** 127.x, 10.x, 172.16–31.x, 192.168.x, 169.254.x, 0.x, 100.64–127.x; ::1, fc00::/7, fe80::/10. */
export function isPrivateIp(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const m = v.replace(/^::ffff:/, "").match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 127 || a === 10 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (v.includes(":")) return v === "::1" || v === "::" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  return false;
}

/** This server or its private network, by name or address. */
export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || isPrivateIp(h);
}

/** How the connection is made: 465 = TLS from the start; otherwise STARTTLS when offered. */
export const secureFor = (security: SmtpSecurity, port: number) => (security === "auto" ? port === 465 : security === "tls");

export function parseSmtpForm(get: (name: SmtpField) => string | null, opts: { allowLocal?: boolean } = {}): { ok: true; value: SmtpInput } | { ok: false; error: SmtpField } {
  const raw = (k: SmtpField) => get(k) ?? "";
  for (const k of ["host", "port", "security", "user", "password", "from", "fromName"] as const) if (/[\r\n]/.test(raw(k))) return { ok: false, error: k };
  const host = raw("host").trim().toLowerCase();
  const ipLike = /^[\d.]+$/.test(host) || host.includes(":");
  if (!host || (!HOSTNAME.test(host) && !(opts.allowLocal && (ipLike || host === "localhost"))) || (isLocalHost(host) && !opts.allowLocal)) return { ok: false, error: "host" };
  const portRaw = raw("port").trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const port = /^\d{1,5}$/.test(portRaw) ? Number(portRaw) : NaN;
  if (!(port >= 1 && port <= 65535)) return { ok: false, error: "port" };
  const security = raw("security") as SmtpSecurity;
  if (!SMTP_SECURITY.includes(security)) return { ok: false, error: "security" };
  const user = raw("user").trim();
  if (user.length > 255) return { ok: false, error: "user" };
  const password = raw("password");
  if (password.length > 500) return { ok: false, error: "password" };
  const from = raw("from").trim().toLowerCase();
  if (!EMAIL.test(from) || from.length > 255) return { ok: false, error: "from" };
  const fromName = raw("fromName").trim();
  if (fromName.length > SMTP_NAME_MAX || /[<>"]/.test(fromName)) return { ok: false, error: "fromName" };
  return { ok: true, value: { host, port, security, user, password: password ? password : null, from, fromName } };
}
