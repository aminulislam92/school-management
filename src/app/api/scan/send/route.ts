// POST /api/scan/send {key, code?} — a phone's scan, or (without a code) its "still here" every 20 s.
// Public: the phone's key is the proof. {ok:false, error:"gone"} tells the phone to stop.
import { phoneSend } from "@/server/scanner/scanner";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { key?: unknown; code?: unknown } | null;
  const r = await phoneSend(body?.key, body?.code);
  const status = r.ok ? 200 : r.error === "gone" ? 410 : r.error === "tooMany" ? 429 : 400;
  return Response.json(r, { status, headers: { "Cache-Control": "no-store" } });
}
