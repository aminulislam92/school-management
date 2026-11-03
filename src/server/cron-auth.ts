// Scheduled jobs (/api/cron/*) are called by a scheduler, not a person: they prove who they
// are with "Authorization: Bearer <CRON_SECRET>". No secret set = jobs are switched off.
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** True only for the right secret. Compares hashes in constant time (no timing leak). */
export function isCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(given), hash(secret));
}
