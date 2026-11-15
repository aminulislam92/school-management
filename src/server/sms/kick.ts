// Send some queued SMS right after the current request (a login code can't wait for the
// next minute's cron run). Outside a request (tests, jobs) it does nothing: the cron sends them.
// First it asks the gateway service which phones are on (gateway-poll.ts): the runner gives SMS
// only to a phone heard from in the last minutes, and without the webhook or the cron nothing
// else would have told us — the code would wait in the queue.
import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { syncGatewayDevices, type DeviceSync } from "./gateway-poll";
import { runSmsQueue } from "./runner";

export function kickSms(ids: number[]) {
  if (ids.length === 0) return;
  try {
    after(async () => {
      const phones = await syncGatewayDevices().catch(() => null); // no gateway account, or the service is down: the runner decides
      await runSmsQueue(new Date(), { only: ids });
      if (process.env.NODE_ENV !== "production") await devReport(ids, phones);
    });
  } catch {
    /* not inside a request */
  }
}

/** Development only: what happened to these SMS, in the `npm run dev` terminal. */
async function devReport(ids: number[], phones: DeviceSync | null) {
  const rows = await db.smsMessage.findMany({ where: { id: { in: ids } }, select: { id: true, to: true, status: true, purpose: true, driver: true, error: true, device: { select: { name: true } } } });
  const provider = (await db.smsProviderConfig.findFirst({ where: { isActive: true }, orderBy: { id: "desc" }, select: { providerKey: true, apiUrl: true } })) ?? null;
  const via = provider?.providerKey === "dev-log" ? "the dev-log provider (printed above, not really sent)" : provider ? `the bulk-SMS provider at ${(provider.apiUrl ?? "").replace(/\?.*$/, "")} — check that it is a real account` : "no provider";
  const gw = !phones ? "gateway check: failed" : phones.ok ? `gateway: ${phones.phones.filter((p) => p.known).length} of our phones in the account` : `gateway check: ${phones.error}`;
  for (const m of rows) {
    const what =
      m.status === "QUEUED" ? `still waiting — no phone heard from in the last 5 minutes (${gw}); see Super admin → SMS → phones` :
      m.status === "FAILED" ? `failed: ${m.error ?? "?"}` :
      `${m.status.toLowerCase()} ${m.driver === "MOBILE_GATEWAY" ? `via phone ${m.device?.name ?? ""}` : `via ${via}, not a phone (${gw}; a phone counts only when heard from in the last 5 minutes)`}`;
    console.log(`[DEV] SMS #${m.id} (${m.purpose}) to ${m.to}: ${what}`);
  }
}
