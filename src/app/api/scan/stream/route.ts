// GET /api/scan/stream?pairing=12 — the computer's live feed of its phones' scans (Server-Sent
// Events). Logged-in staff, their own pairing only. Every ~0.7 s it asks the database what's new
// (works with several app servers too); events: "scan" (one resolved scan, with its id so a
// reconnecting browser continues after it — Last-Event-ID, or ?after= after a page load), "phones",
// and "end" when the QR has
// ended or expired. The browser's EventSource reconnects by itself; we close after 10 minutes.
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { pairingUpdates } from "@/server/scanner/scanner";
import { canSeeStudent } from "@/server/students/profile";

const TICK_MS = 700;
const LIFE_MS = 10 * 60_000;

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  const user = await getCurrentUser();
  if (!school || !user || user.mustChangePassword || !(can(user.roles, "student.read") || can(user.roles, "library.manage"))) return new Response("Forbidden", { status: 403 }); // T16.5: the library desk too
  const pairingId = Number(new URL(request.url).searchParams.get("pairing"));
  if (!Number.isInteger(pairingId) || pairingId <= 0) return new Response("Bad request", { status: 400 });
  const sdb = forSchool(school.id);
  const canOpen = (id: number) => canSeeStudent(sdb, user, id);
  const canFees = can(user.roles, "fee.collect"); // a scanned receipt opens only for those who take fees
  // first look: the pairing must be this user's
  const first = await pairingUpdates(sdb, pairingId, user.id, 2 ** 31 - 1, canOpen, new Date(), canFees);
  if (!first) return new Response("Gone", { status: 410 });
  if (new URL(request.url).searchParams.has("check")) return new Response(null, { status: 204 }); // "is my QR still on?"
  // Where to continue: after the last scan this browser got (Last-Event-ID on a reconnect, ?after=
  // after a page load), but never with scans older than half a minute: a page opened later must
  // not jump to students scanned long ago.
  const given = Number(request.headers.get("last-event-id")) || Number(new URL(request.url).searchParams.get("after")) || 0;
  const old = await sdb.scanEvent.findFirst({ where: { pairingId, createdAt: { lt: new Date(Date.now() - 30_000) } }, orderBy: { id: "desc" }, select: { id: true } });
  let after = Math.max(given, old?.id ?? 0);
  if (!given) {
    const last = await sdb.scanEvent.findFirst({ where: { pairingId }, orderBy: { id: "desc" }, select: { id: true } });
    after = last?.id ?? 0;
  }

  const enc = new TextEncoder();
  let gone = false; // the browser left (tab closed, page changed)
  request.signal.addEventListener("abort", () => (gone = true));
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      gone = true;
    },
    async start(controller) {
      const send = (event: string, data: unknown, id?: number) => {
        if (!gone) controller.enqueue(enc.encode(`${id ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      const started = Date.now();
      let phones = "";
      let quietSince = Date.now();
      send("phones", first.phones);
      phones = JSON.stringify(first.phones);
      try {
        while (!gone && Date.now() - started < LIFE_MS) {
          const u = await pairingUpdates(sdb, pairingId, user.id, after, canOpen, new Date(), canFees);
          if (!u) {
            send("end", {});
            break;
          }
          for (const s of u.scans) {
            send("scan", s, s.id);
            after = s.id;
            quietSince = Date.now();
          }
          const p = JSON.stringify(u.phones);
          if (p !== phones) {
            send("phones", u.phones);
            phones = p;
          }
          if (Date.now() - quietSince > 15_000) {
            if (!gone) controller.enqueue(enc.encode(": still here\n\n")); // keeps proxies from closing a quiet connection
            quietSince = Date.now();
          }
          await new Promise((r) => setTimeout(r, TICK_MS));
        }
      } catch {
        // the browser went away mid-write, or the database blinked: EventSource reconnects
      }
      if (!gone) {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
