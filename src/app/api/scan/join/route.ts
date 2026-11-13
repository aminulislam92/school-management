// POST /api/scan/join {token, name?} — a phone opened a computer's scanner QR (public: the token is
// the proof). Answers {ok, key, name} — the phone keeps the key for its scans — or {ok:false, error}.
import { joinPairing } from "@/server/scanner/scanner";
import { phoneName } from "@/server/scanner/scan-rules";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; name?: unknown } | null;
  const r = await joinPairing(body?.token, phoneName(request.headers.get("user-agent"), typeof body?.name === "string" ? body.name : null));
  return Response.json(r, { status: r.ok ? 200 : 410, headers: { "Cache-Control": "no-store" } });
}
