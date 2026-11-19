// Is maintenance mode on right now? For src/proxy.ts. MAINTENANCE_MODE in .env decides
// without asking anyone; otherwise the super admin's switch is fetched from this same server
// (/api/maintenance/state reads the database) at most every 10 seconds and kept in memory.
// If that fetch fails the last answer stands (off at start): a slow database never flips
// every school into maintenance, and never out of it either.
import { envMaintenance, MAINTENANCE_OFF, MAINTENANCE_STATE_PATH, type Maintenance } from "./maintenance";

const TTL_MS = 10_000;
type Cache = { value: Maintenance; at: number; pending?: Promise<Maintenance> };
const g = globalThis as unknown as { __maintenance?: Cache };

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

function parse(data: unknown): Maintenance | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.on !== "boolean") return null;
  return {
    on: d.on,
    note: typeof d.note === "string" && d.note ? d.note : null,
    until: typeof d.until === "string" && d.until ? d.until : null,
    source: d.on ? "setting" : null,
  };
}

export async function currentMaintenance({
  env = process.env.MAINTENANCE_MODE,
  base = `http://127.0.0.1:${process.env.PORT || "3000"}`,
  fetchFn = (u, i) => fetch(u, i),
  now = Date.now(),
}: { env?: string; base?: string; fetchFn?: Fetch; now?: number } = {}): Promise<Maintenance> {
  if (envMaintenance(env)) return { on: true, note: null, until: null, source: "env" };
  const cache = (g.__maintenance ??= { value: MAINTENANCE_OFF, at: -Infinity });
  if (now - cache.at < TTL_MS) return cache.value;
  if (cache.pending) return cache.pending;
  cache.pending = fetchFn(base + MAINTENANCE_STATE_PATH, { cache: "no-store", signal: AbortSignal.timeout(1500) })
    .then(async (r) => (r.ok ? parse(await r.json()) : null))
    .catch(() => null)
    .then((fresh) => {
      cache.value = fresh ?? cache.value;
      cache.at = now;
      cache.pending = undefined;
      return cache.value;
    });
  return cache.pending;
}

/** Tests only: forget what was fetched. */
export function resetMaintenanceCache() {
  g.__maintenance = undefined;
}
