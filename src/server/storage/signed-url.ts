// Signed file addresses: /api/files/schools/12/students/7-ab12.jpg?exp=1793000000&sig=...
// Only a page that has already checked "may this user see this student?" hands
// out the address, and it stops working after a while. So a copied or guessed
// link is useless: another school, a logged-out visitor or a link from last week
// all get "not found".
//
// The expiry is rounded to the hour, so the same picture keeps the same address
// for an hour and the browser can cache it (a new address every second would
// download the photo again on every page).
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const HOUR = 3600;

function secretOf(secret: string | undefined): string {
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET is missing or shorter than 32 characters. See .env.example.");
  return secret;
}

/** HMAC of the key and the expiry. The "file:" label keeps it apart from other uses of AUTH_SECRET. */
export function fileSignature(key: string, exp: number, secret = process.env.AUTH_SECRET): string {
  return createHmac("sha256", secretOf(secret)).update(`file:${key}:${exp}`).digest("base64url");
}

/** Expiry (unix seconds): the end of the next full hour, so between 1 and 2 hours from now. */
export function expiryFor(nowMs: number): number {
  return Math.floor(nowMs / 1000 / HOUR) * HOUR + 2 * HOUR;
}

/** The address for a private file. null when there is no file. */
export function signedFileUrl(key: string | null | undefined, nowMs = Date.now(), secret = process.env.AUTH_SECRET): string | null {
  if (!key) return null;
  const exp = expiryFor(nowMs);
  return `/api/files/${key}?exp=${exp}&sig=${fileSignature(key, exp, secret)}`;
}

/**
 * Checks ?exp= and ?sig= from the address.
 * Returns the seconds left, or null when the link is wrong or old.
 */
export function checkFileSignature(
  key: string,
  exp: string | null,
  sig: string | null,
  nowMs = Date.now(),
  secret = process.env.AUTH_SECRET,
): number | null {
  if (!exp || !sig || !/^\d{1,12}$/.test(exp)) return null;
  const left = Number(exp) - Math.floor(nowMs / 1000);
  if (left <= 0 || left > 2 * HOUR) return null; // expired, or a made-up far-future expiry
  const expected = Buffer.from(fileSignature(key, Number(exp), secret));
  const given = Buffer.from(sig);
  // Compare in constant time, so the answer time doesn't leak how many characters were right.
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return left;
}
