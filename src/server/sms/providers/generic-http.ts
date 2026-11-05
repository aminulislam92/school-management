// A provider adapter that works with most Bangladeshi bulk-SMS companies: their "send" API is
// one GET address with the key, sender, number and text in it. The super admin pastes that
// address from the company's documentation with placeholders:
//   {api_key}  {sender_id}  {to} (8801XXXXXXXXX)  {to_local} (01XXXXXXXXX)  {message}
// e.g. https://example-sms.com/api/send?api_key={api_key}&senderid={sender_id}&number={to}&message={message}
// Every value is URL-encoded (Bangla text too). Sent = a 2xx reply that contains `successText`
// (when one is set, e.g. "202" or "success"). 5xx / network trouble → try again later;
// 4xx (wrong key, blocked number) → don't.
import type { HttpRequest, OutgoingSms, ProviderAdapter, ProviderConfig, SendResult } from "../adapter";

export const PLACEHOLDERS = ["{api_key}", "{sender_id}", "{to}", "{to_local}", "{message}"] as const;

export function checkTemplate(url: string): { ok: true } | { ok: false; error: "url" | "placeholders" } {
  let u: URL;
  try {
    u = new URL(url.replace(/\{[a-z_]+\}/g, "x"));
  } catch {
    return { ok: false, error: "url" };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, error: "url" };
  return url.includes("{to}") || url.includes("{to_local}") ? (url.includes("{message}") ? { ok: true } : { ok: false, error: "placeholders" }) : { ok: false, error: "placeholders" };
}

export const genericHttp: ProviderAdapter = {
  key: "generic-http",
  name: "Generic HTTP (GET)",
  defaultUrl: "",
  buildRequest(cfg: ProviderConfig, msg: OutgoingSms): HttpRequest {
    const values: Record<string, string> = {
      "{api_key}": cfg.apiKey,
      "{sender_id}": cfg.senderId ?? "",
      "{to}": `88${msg.to}`,
      "{to_local}": msg.to,
      "{message}": msg.body,
    };
    const url = (cfg.apiUrl ?? "").replace(/\{(api_key|sender_id|to|to_local|message)\}/g, (k) => encodeURIComponent(values[k]));
    return { url, method: "GET", headers: { Accept: "application/json, text/plain, */*" } };
  },
  parseResponse(status: number, text: string, cfg: ProviderConfig): SendResult {
    const short = text.replace(/\s+/g, " ").trim().slice(0, 300);
    if (status >= 500) return { ok: false, error: `HTTP ${status}: ${short}`, retry: true };
    if (status < 200 || status >= 300) return { ok: false, error: `HTTP ${status}: ${short}`, retry: false };
    if (cfg.successText && !text.includes(cfg.successText)) return { ok: false, error: `reply: ${short}`, retry: false };
    return { ok: true, status: "SENT", externalId: externalIdOf(text) };
  },
};

/** Many replies are JSON with an id somewhere; keep it for delivery reports (T5.5). */
function externalIdOf(text: string): string | null {
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    for (const k of ["message_id", "messageId", "sms_id", "smsId", "id", "msgid"]) {
      const v = j[k] ?? (j.data as Record<string, unknown> | undefined)?.[k];
      if (typeof v === "string" || typeof v === "number") return String(v).slice(0, 100);
    }
  } catch {
    /* not JSON */
  }
  return null;
}
