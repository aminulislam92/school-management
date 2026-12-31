// T28.9: keeping the entry forms (তথ্য সংগ্রহ) from being filled with rubbish by whoever has the
// link. No database here, so the server and the tests share the rules:
//   limits      per phone (its mark, a cookie) a day, per mobile number in a session
//   suspicion   many entries from one phone, a name nobody has — shown to the office, never
//               ticked by "everyone without a problem"
//   mobile code the guardian's number proved by an SMS code (a class form with phoneCheck on):
//               the code is kept only as an HMAC; a right code gives a proof for an hour, which
//               the send carries — brothers and sisters can be sent with the same proof.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Entries the families' link takes from one phone (its cookie) in 24 hours, by default; each class's form sets its own (T28.11). */
export const ENTRY_PER_DEVICE_DAY = 5;
export const PER_DEVICE_MIN = 1;
export const PER_DEVICE_MAX = 200;
/** Entries one guardian's mobile may have in a session, rejected ones left out: hardly a family has more children in one school. */
export const ENTRY_PER_PHONE = 4;
/** From one phone more than this many: the office is told to look. */
export const SUSPECT_PER_DEVICE = 3;
/**
 * When "many from one phone" shows, for a class's limit: as before (more than 3) at the default
 * or lower; a class opened wider for a teacher only when its own limit is passed (T28.11).
 */
export const suspectFrom = (perDeviceDay: number) => (perDeviceDay <= ENTRY_PER_DEVICE_DAY ? SUSPECT_PER_DEVICE : perDeviceDay);
/** The office's number, read: a whole number in range, else null. */
export function parsePerDevice(raw: string): number | null {
  const v = raw.trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  if (!/^\d{1,3}$/.test(v)) return null;
  const n = Number(v);
  return n >= PER_DEVICE_MIN && n <= PER_DEVICE_MAX ? n : null;
}
/** Rejected in one go. */
export const REJECT_MAX = 200;

export const DEVICE_COOKIE = "sd_entry";
export const DEVICE_RE = /^[A-Za-z0-9_-]{16,40}$/;

/** A child's name nobody has: digits, one letter four times in a row, keyboard runs, fewer than 3 letters. */
export function oddName(name: string): boolean {
  const v = name.normalize("NFC").trim().toLowerCase();
  const letters = v.replace(/[\s.\-'’]/g, "");
  if ([...letters].length < 3) return true;
  if (/[0-9০-৯]/.test(v)) return true;
  if (/(.)\1{3,}/u.test(letters)) return true;
  return ["asdf", "qwer", "zxcv", "hjkl", "abcd", "test", "xxx"].some((run) => letters.includes(run));
}

// ── The mobile code ────────────────────────────────────────────────────

export const CODE_RESEND_SECONDS = 60;
export const CODE_PER_PHONE_HOUR = 5;
/** Codes asked from one internet address in an hour: every code is an SMS the school pays for. */
export const CODE_PER_IP_HOUR = 20;
/** Codes a school sends in a day, at most: nobody can spend its credits away. */
export const CODE_PER_SCHOOL_DAY = 300;
export const CODE_ATTEMPTS = 5;
export const PROOF_MINUTES = 60;

const secretOf = (secret: string | undefined) => {
  if (!secret) throw new Error("AUTH_SECRET is missing. See .env.example.");
  return secret;
};

export function hashEntryCode(schoolId: number, formId: number, phone: string, code: string, secret = process.env.AUTH_SECRET): string {
  return createHmac("sha256", secretOf(secret)).update(`entry-code:${schoolId}:${formId}:${phone}:${code}`).digest("hex");
}

const proofMac = (schoolId: number, phone: string, until: number, secret: string) =>
  createHmac("sha256", secret).update(`entry-phone:${schoolId}:${phone}:${until}`).digest("base64url");

/** What the form carries after a right code: until when, and a signature over the school and the number. */
export function makePhoneProof(schoolId: number, phone: string, now: Date, secret = process.env.AUTH_SECRET): string {
  const until = now.getTime() + PROOF_MINUTES * 60_000;
  return `${until}.${proofMac(schoolId, phone, until, secretOf(secret))}`;
}

export function checkPhoneProof(schoolId: number, phone: string, proof: string, now: Date, secret = process.env.AUTH_SECRET): boolean {
  const m = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(proof.trim());
  if (!m) return false;
  const until = Number(m[1]);
  if (until < now.getTime() || until > now.getTime() + PROOF_MINUTES * 60_000) return false;
  const a = Buffer.from(m[2]);
  const b = Buffer.from(proofMac(schoolId, phone, until, secretOf(secret)));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The code typed: Bangla digits too, spaces away. */
export const cleanCode = (raw: string) => raw.replace(/\s/g, "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
