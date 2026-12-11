// The HTTP side of the machines' calls (T23.2): plain-text answers, the serial and the caller's
// address from the request, a cap on what we read. Shared by the three /iclock routes.
import "server-only";
import type { Refusal } from "./adms-server";

export const MAX_BODY = 5 * 1024 * 1024;

export const text = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** A refusal the machine understands as "not now": it keeps its records and tries again. */
export function refused(why: Refusal) {
  return text(why === "unknown" ? "UNKNOWN DEVICE" : "BUSY", why === "unknown" ? 401 : 503);
}

/** The caller's address as Caddy passed it on. */
export const callerIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;

/** The body, or null when it is bigger than we take. */
export async function bodyText(req: Request): Promise<string | null> {
  const size = Number(req.headers.get("content-length") ?? "0");
  if (size > MAX_BODY) return null;
  const t = await req.text();
  return t.length > MAX_BODY ? null : t;
}
