// The provider API driver (PUSH): the platform's active bulk-SMS account sends one message.
// Used by the queue runner (T5.4) and by "Send a test SMS" on /super/sms.
import "server-only";
import { db } from "@/lib/db";
import { open } from "@/server/crypto/secret-box";
import type { OutgoingSms, SendResult, SmsDriver } from "../adapter";
import { providerFor } from "../providers";

export type ProviderSend = SendResult & { providerConfigId: number | null; costPaisa: number | null };
type Fetch = (url: string, init: RequestInit) => Promise<{ status: number; text(): Promise<string> }>;

export async function activeProvider() {
  return db.smsProviderConfig.findFirst({ where: { isActive: true }, orderBy: { id: "desc" } });
}

export async function sendViaProvider(msg: OutgoingSms, { fetchImpl = fetch as Fetch, env = process.env.NODE_ENV } = {}): Promise<ProviderSend> {
  const cfg = await activeProvider();
  const none = { providerConfigId: null, costPaisa: null };
  if (!cfg) return { ok: false, error: "no SMS provider is set up", retry: true, ...none };
  const adapter = providerFor(cfg.providerKey);
  if (!adapter) return { ok: false, error: `unknown provider "${cfg.providerKey}"`, retry: true, ...none };
  const ids = { providerConfigId: cfg.id, costPaisa: cfg.costPaisa * msg.parts };

  if (adapter.key === "dev-log") {
    if (env === "production") return { ok: false, error: "the development provider can't send in production", retry: true, ...none };
    console.log(`[DEV] SMS to ${msg.to} (${msg.parts} part${msg.parts > 1 ? "s" : ""}, ${msg.purpose}): ${msg.body}`);
    return { ok: true, status: "SENT", externalId: null, ...ids, costPaisa: 0 };
  }

  let apiKey: string;
  try {
    apiKey = open(cfg.apiKeyEnc);
  } catch {
    return { ok: false, error: "the saved API key can't be read (SECRET_BOX_KEY changed?) — save it again", retry: true, ...none };
  }
  const conf = { apiUrl: cfg.apiUrl, apiKey, senderId: cfg.senderId, isMasking: cfg.isMasking, successText: cfg.successText };
  const req = adapter.buildRequest(conf, msg);
  try {
    const res = await fetchImpl(req.url, { method: req.method, headers: req.headers, body: req.body, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    const r = adapter.parseResponse(res.status, await res.text(), conf);
    return { ...r, ...ids };
  } catch (e) {
    // Never put the address in the error: it holds the API key.
    return { ok: false, error: `network: ${e instanceof Error ? e.name : "error"}`, retry: true, ...ids };
  }
}

export const providerDriver: SmsDriver = {
  kind: "PROVIDER_API",
  ready: async () => !!(await activeProvider()),
  send: (msg) => sendViaProvider(msg),
};
