// The pieces of the automatic SMS (T5.8): how dates, money, GPA and class look inside an SMS,
// and the `refKey` that says what a message is about. Pure: no database, so it has tests.
// The language is the school's default language; Bangla gets Bangla digits.
export type SmsLocale = "bn" | "en";

/** What happened to an automatic SMS, for the page that caused it (no database types: client components show it). */
export type AutoSms =
  | { status: "queued"; queued: number; noPhone: number; sendAfter: Date | null; stopped?: number } // stopped: absent too long, the daily SMS no longer goes (T5.8a)
  | { status: "credits"; needed: number; balance: number }
  | { status: "off" | "nothing" | "error" };
export const smsLocale = (l: string | null | undefined): SmsLocale => (l === "en" ? "en" : "bn");
const tag = (l: SmsLocale) => (l === "bn" ? "bn-BD" : "en-GB");

/** An absence SMS waits this long, so a teacher who fixes a wrong mark doesn't send it. */
export const ABSENT_DELAY_MINUTES = 10;

/** "2026-11-06" → "৬ নভেম্বর" / "6 November". */
export function smsDate(ymd: string, l: SmsLocale): string {
  return new Intl.DateTimeFormat(tag(l), { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
}

/** A time in Dhaka with its date: "৫ ডিসেম্বর, সকাল ১০:০০" / "5 December, 10:00 am". */
export function smsDateTime(at: Date, l: SmsLocale): string {
  const local = new Date(at.getTime() + 6 * 3600_000); // Dhaka is UTC+6, no summer time
  const h = local.getUTCHours();
  const m = String(local.getUTCMinutes()).padStart(2, "0");
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (l === "en") return `${smsDate(local.toISOString().slice(0, 10), l)}, ${h12}:${m} ${h < 12 ? "am" : "pm"}`;
  const part = h < 4 ? "রাত" : h < 6 ? "ভোর" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
  const digits = (x: string) => x.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
  return `${smsDate(local.toISOString().slice(0, 10), l)}, ${part} ${digits(`${h12}:${m}`)}`;
}

/** The time alone (T23.6): "সকাল ৮:০৫" / "8:05 am". */
export function smsTime(at: Date, l: SmsLocale): string {
  const local = new Date(at.getTime() + 6 * 3600_000);
  const h = local.getUTCHours();
  const m = String(local.getUTCMinutes()).padStart(2, "0");
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (l === "en") return `${h12}:${m} ${h < 12 ? "am" : "pm"}`;
  const part = h < 4 ? "রাত" : h < 6 ? "ভোর" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
  return `${part} ${`${h12}:${m}`.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)])}`;
}

/** "1500.00" → "১,৫০০"; "1500.50" → "১,৫০০.৫০". Money comes as a string (Decimal), never a float. */
export function smsAmount(amount: string, l: SmsLocale): string {
  const [whole, frac = ""] = amount.split(".");
  const cents = frac.padEnd(2, "0").slice(0, 2);
  const w = new Intl.NumberFormat(tag(l), { useGrouping: true }).format(BigInt(whole.replace(/^-/, "") || "0"));
  const digits = (s: string) => (l === "bn" ? s.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : s);
  return (amount.startsWith("-") ? "-" : "") + w + (cents !== "00" ? "." + digits(cents) : "");
}

/** GPA with its letter: "৪.৫০ (A)"; a plain number in the other cases. */
export function smsGpa(gpa: string, letter: string, l: SmsLocale): string {
  if (letter === "") return "—"; // comment-only class: no GPA
  const g = Number(gpa).toFixed(2);
  return `${l === "bn" ? g.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : g} (${letter})`;
}

export const smsInt = (n: number | null, l: SmsLocale) => (n === null ? "—" : new Intl.NumberFormat(tag(l)).format(n));

/** "ষষ্ঠ শ্রেণি-ক" / "Class Six-A" (templates already put {class} in brackets). */
export const smsClass = (className: string, section: string | null) => (section ? `${className}-${section}` : className);

/** A final result has no exam name. */
export const finalResultName = (l: SmsLocale) => (l === "bn" ? "বার্ষিক ফলাফল" : "Annual result");

// ── refKey: what one SMS is about ────────────────────────────────────────────
export const absentKey = (enrollmentId: number, ymd: string) => `absent:${enrollmentId}:${ymd}`;
/** Once per streak: the day it began is in the key. */
export const absentStreakKey = (enrollmentId: number, since: string) => `absent-streak:${enrollmentId}:${since}`;
export const absentStreakPrefix = (enrollmentId: number) => `absent-streak:${enrollmentId}:`;
export const receiptKey = (paymentId: number) => `receipt:${paymentId}`;
// T23.6: reached school / left, once a day each
export const arrivedKey = (enrollmentId: number, ymd: string) => `arrived:${enrollmentId}:${ymd}`;
export const departedKey = (enrollmentId: number, ymd: string) => `departed:${enrollmentId}:${ymd}`;
/** GPA and position are in it: a result corrected and published again sends one new SMS; the same result never twice. */
export const resultKey = (batchId: number, enrollmentId: number, gpa: string, position: number | null) => `result:${batchId}:${enrollmentId}:${Number(gpa).toFixed(2)}:${position ?? "-"}`;
export const resultPrefix = (batchId: number) => `result:${batchId}:`;

// T4.19: marks entry requests (to staff). One per request and phone; the answer once per request.
export const marksRequestKey = (requestId: number, phone: string) => `marks-request:${requestId}:${phone}`;
export const marksDecisionKey = (requestId: number) => `marks-decision:${requestId}`;

// T8: staff leave. One per request and admin phone; the answer once per request.
export const leaveRequestKey = (requestId: number, phone: string) => `leave-request:${requestId}:${phone}`;
export const leaveDecisionKey = (requestId: number) => `leave-decision:${requestId}`;
export const studentLeaveRequestKey = (requestId: number, phone: string) => `student-leave-request:${requestId}:${phone}`;
export const studentLeaveDecisionKey = (requestId: number) => `student-leave-decision:${requestId}`;

/** The declining admin's note as it goes into the SMS: "কারণ: …।" — or nothing (no double spaces left). */
export function smsNote(note: string | null, l: SmsLocale): string {
  const n = (note ?? "").trim();
  if (!n) return "";
  return l === "bn" ? `কারণ: ${n.replace(/[।.]$/, "")}।` : `Reason: ${n.replace(/\.$/, "")}.`;
}

/** A filled template without the doubled spaces an empty variable leaves. */
export const tidySms = (text: string) => text.replace(/[ \t]{2,}/g, " ").replace(/ ([।.,])/g, "$1").trim();
