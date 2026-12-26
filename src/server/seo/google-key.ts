// The Google service account the super admin pastes on /super/search (T19.4): the JSON key file
// Google Cloud gives ("Keys → Add key → JSON"). Only its email and private key are kept; the rest
// (project, key id, links) is not needed to sign in. No database here, so it can be tested.
import { createPrivateKey } from "node:crypto";

export type ServiceAccount = { email: string; privateKey: string };
export type KeyError = "empty" | "notJson" | "notServiceAccount" | "noEmail" | "noKey" | "badKey";

const EMAIL = /^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/i;

/** Reads a pasted key file. A key whose `private_key` can't be loaded is refused here, not at the first submit. */
export function parseServiceAccount(text: string): { ok: true; value: ServiceAccount } | { ok: false; error: KeyError } {
  const raw = text.trim();
  if (!raw) return { ok: false, error: "empty" };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: "notJson" };
  }
  if (!json || typeof json !== "object") return { ok: false, error: "notJson" };
  const o = json as Record<string, unknown>;
  if (o.type !== "service_account") return { ok: false, error: "notServiceAccount" };
  const email = typeof o.client_email === "string" ? o.client_email.trim() : "";
  if (!EMAIL.test(email)) return { ok: false, error: "noEmail" };
  // a key copied through some editors keeps "\n" as two characters
  const privateKey = typeof o.private_key === "string" ? o.private_key.replace(/\\n/g, "\n").trim() + "\n" : "";
  if (!privateKey.includes("PRIVATE KEY")) return { ok: false, error: "noKey" };
  try {
    createPrivateKey(privateKey);
  } catch {
    return { ok: false, error: "badKey" };
  }
  return { ok: true, value: { email, privateKey } };
}

/** The property every school on a subdomain belongs to: the saved one, else the main domain's Domain property. */
export function defaultProperty(rootDomain: string): string {
  const host = rootDomain.replace(/:\d+$/, "").toLowerCase();
  return `sc-domain:${host}`;
}

/** "sc-domain:example.com" or "https://example.com/" — what Search Console calls a property. */
export function parseProperty(input: string): string | null {
  const v = input.trim().toLowerCase();
  if (!v) return null;
  const domain = /^sc-domain:([a-z0-9-]+(\.[a-z0-9-]+)+)$/.exec(v);
  if (domain) return `sc-domain:${domain[1]}`;
  const prefix = /^https?:\/\/([a-z0-9-]+(\.[a-z0-9-]+)+)\/?$/.exec(v);
  if (prefix) return `${v.startsWith("https") ? "https" : "http"}://${prefix[1]}/`;
  return null;
}

/** Whether a URL belongs to a property (a Domain property covers every subdomain). */
export function propertyCovers(property: string, url: string): boolean {
  let host: string;
  try {
    host = new URL(url).host.toLowerCase();
  } catch {
    return false;
  }
  if (property.startsWith("sc-domain:")) {
    const d = property.slice("sc-domain:".length);
    return host === d || host.endsWith(`.${d}`);
  }
  return url.toLowerCase().startsWith(property);
}
