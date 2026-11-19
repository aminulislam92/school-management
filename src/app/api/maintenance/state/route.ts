// GET /api/maintenance/state — the super admin's maintenance switch (T7.10), for src/proxy.ts
// on this same server (src/lib/maintenance-state.ts keeps the answer for 10 seconds).
// Nothing secret, but Caddy hides it from outside anyway (deploy/Caddyfile).
import { connection } from "next/server";
import { maintenanceSetting } from "@/server/super/maintenance";

export async function GET() {
  await connection();
  const m = await maintenanceSetting();
  return Response.json(
    { on: m.on, note: m.note, until: m.until?.toISOString() ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
