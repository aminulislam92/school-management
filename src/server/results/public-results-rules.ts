// The website's result search (/results) — the rules, without the database (easy to test):
//   - what a visitor types: the result (an exam's or the final), section, roll, date of birth,
//     and the answer to a small sum ("৩ + ৫ = ?") so nobody pulls a whole class by script;
//   - the sum's token: an HMAC of the answer and its expiry (AUTH_SECRET), so the page keeps no state;
//   - the marksheet link: "<resultId>-<expiry>-<signature>", good for an hour, so a result
//     id can't be guessed or counted through;
//   - how often one address may search: 10 a minute (this server's memory, like search-limit.ts).
import { createHmac, timingSafeEqual } from "node:crypto";
import { toEnglishDigits } from "@/lib/bangla";
import { isYmd } from "@/lib/dates";

const secretOf = (secret = process.env.AUTH_SECRET) => {
  if (!secret) throw new Error("AUTH_SECRET is missing. See .env.example.");
  return secret;
};
const sign = (text: string, secret?: string) => createHmac("sha256", secretOf(secret)).update(text).digest("base64url").slice(0, 16);
const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// ── the small sum ──
export const CAPTCHA_MINUTES = 15;

/** Two numbers from 1 to 9 and a token that knows their sum (not the sum itself). */
export function newCaptcha(schoolId: number, now: Date, random = Math.random, secret?: string) {
  const a = 1 + Math.floor(random() * 9);
  const b = 1 + Math.floor(random() * 9);
  const exp = Math.floor(now.getTime() / 1000) + CAPTCHA_MINUTES * 60;
  return { a, b, token: `${exp}.${sign(`cap:${schoolId}:${a + b}:${exp}`, secret)}` };
}

/** Is this the right sum, and is the question still fresh? */
export function captchaOk(schoolId: number, token: string, answer: string, now: Date, secret?: string): boolean {
  const m = /^(\d{10})\.([A-Za-z0-9_-]{16})$/.exec(token);
  const n = Number(toEnglishDigits(answer.trim()));
  if (!m || !Number.isInteger(n) || n < 2 || n > 18) return false;
  const exp = Number(m[1]);
  if (exp * 1000 < now.getTime()) return false;
  return same(m[2], sign(`cap:${schoolId}:${n}:${exp}`, secret));
}

// ── the marksheet link ──
export const MARKSHEET_LINK_MINUTES = 60;

export function marksheetCode(schoolId: number, resultId: number, now: Date, secret?: string): string {
  const exp = Math.floor(now.getTime() / 1000) + MARKSHEET_LINK_MINUTES * 60;
  return `${resultId}-${exp}-${sign(`pubms:${schoolId}:${resultId}:${exp}`, secret)}`;
}

/** The result id the link stands for, or null (wrong, another school's, or past its hour). */
export function resultIdFromCode(schoolId: number, code: string, now: Date, secret?: string): number | null {
  const m = /^([1-9]\d{0,9})-(\d{10})-([A-Za-z0-9_-]{16})$/.exec(code);
  if (!m) return null;
  const [id, exp] = [Number(m[1]), Number(m[2])];
  if (exp * 1000 < now.getTime()) return null;
  return same(m[3], sign(`pubms:${schoolId}:${id}:${exp}`, secret)) ? id : null;
}

// ── what the visitor typed ──
export type LookupInput = { batchId: number; sectionId: number | null; roll: number; dob: string | null; answer: string; token: string };
export type LookupField = "batch" | "roll" | "dob" | "answer";

/** Bangla or English digits are both fine. The date of birth only when the school asks for it. */
export function parseLookup(raw: Record<string, string>, needDob: boolean): { ok: true; input: LookupInput } | { ok: false; errors: Partial<Record<LookupField, true>> } {
  const int = (s: string | undefined) => {
    const n = Number(toEnglishDigits((s ?? "").trim()));
    return Number.isInteger(n) && n > 0 && n < 1e9 ? n : null;
  };
  const batchId = int(raw.batch);
  const sectionId = int(raw.section);
  const roll = int(raw.roll);
  const dob = toEnglishDigits((raw.dob ?? "").trim());
  const errors: Partial<Record<LookupField, true>> = {};
  if (!batchId) errors.batch = true;
  if (!roll || roll > 9999) errors.roll = true;
  if (needDob && !isYmd(dob)) errors.dob = true;
  if (!(raw.answer ?? "").trim()) errors.answer = true;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, input: { batchId: batchId!, sectionId, roll: roll!, dob: needDob ? dob : null, answer: raw.answer ?? "", token: raw.token ?? "" } };
}

// ── how often ──
const LIMIT = 10;
const WINDOW_MS = 60_000;
const MAX_KEYS = 5000;
const hits = new Map<string, { n: number; until: number }>();

/** Counts one search for this address; false when it has searched too often this minute. */
export function lookupAllowed(key: string, now = Date.now()): boolean {
  const h = hits.get(key);
  if (!h || h.until <= now) {
    if (hits.size >= MAX_KEYS) hits.delete(hits.keys().next().value!);
    hits.set(key, { n: 1, until: now + WINDOW_MS });
    return true;
  }
  h.n += 1;
  return h.n <= LIMIT;
}
