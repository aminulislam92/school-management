// The record a help request's PDF proves, and its check code (T6.16). Server only (node:crypto).
import "server-only";
import { createHash } from "node:crypto";

/** What the PDF proves: the request and every answer, exactly as kept. */
export type HelpRecord = {
  number: string;
  school: { code: string; nameBn: string };
  requestedBy: string;
  createdAt: Date;
  category: string;
  subject: string;
  body: string;
  contactPhone: string | null;
  status: string;
  replies: { at: Date; fromPlatform: boolean; author: string; body: string }[];
};

/**
 * The check code printed on the PDF: SHA-256 of the record's exact contents. The page shows the
 * same code, so a printed copy whose words were changed later won't match. "1A2B-3C4D-…" (20 hex).
 */
export function helpCheckCode(r: HelpRecord): string {
  const canonical = JSON.stringify([r.number, r.school.code, r.requestedBy, r.createdAt.toISOString(), r.category, r.subject, r.body, r.contactPhone ?? "", r.replies.map((x) => [x.at.toISOString(), x.fromPlatform, x.author, x.body])]);
  const hex = createHash("sha256").update(canonical, "utf8").digest("hex").slice(0, 20).toUpperCase();
  return hex.match(/.{4}/g)!.join("-");
}
