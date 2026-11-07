// Online admission (T6.9): the rules of the circular form and the parents' application form,
// with no database, so forms import them and the rules have unit tests.
//
// A circular is the school's admission notice for one session: dates, notes, and one row per
// class it admits into: how many seats, the application fee (৳, 0 = free) and how children
// are chosen (LOTTERY or an admission EXAM). It is a draft until published; parents can apply
// from the first moment of applyFrom to the last moment of applyTo (Dhaka days).
import type { AdmissionSelection } from "@prisma/client";
import { z } from "zod";
import { toEnglishDigits } from "@/lib/bangla";
import { dhakaDayEnd, dhakaDayStart, isYmd, toDhakaYmd } from "@/lib/dates";
import { bdPhone, birthRegNo, GENDERS, nameBn, nameEn, RELATIONS, RELIGIONS } from "@/server/students/admission-schema";

export const SELECTIONS = ["LOTTERY", "EXAM"] as const satisfies readonly AdmissionSelection[];
export const TITLE_MAX = 150;
export const NOTES_MAX = 5000;
export const SEATS_MAX = 5000;
export const FEE_MAX = 10000; // ৳ — an application fee, not a tuition fee
/** Applications from one internet address to one school in an hour (a school's own office PC may apply for many). */
export const APPLY_PER_IP_HOUR = 20;
/** Applications with one phone number in one circular (brothers and sisters, twins). */
export const APPLY_PER_PHONE = 5;

const clean = (v: FormDataEntryValue | null) => String(v ?? "").replace(/\s+/g, " ").trim();
const int = (v: FormDataEntryValue | null) => {
  const s = toEnglishDigits(String(v ?? "")).trim();
  return /^\d{1,9}$/.test(s) ? Number(s) : null;
};

// ── The circular ───────────────────────────────────────────────────────

/** One class: its seats, fee and selection; `isOpen` false = stopped early; its own dates (inside the circular's) or null. */
export type SeatInput = { classId: number; seats: number; fee: string; selection: AdmissionSelection; isOpen: boolean; applyFrom: string | null; applyTo: string | null };
export type CircularInput = { sessionId: number; title: string; notes: string | null; applyFrom: string; applyTo: string; seats: SeatInput[] };

/** "500", "৫০০", "500.5" → "500.50"; empty → "0.00"; anything else → null. */
export function parseFee(v: FormDataEntryValue | null): string | null {
  const s = toEnglishDigits(String(v ?? "")).replace(/,/g, "").trim();
  if (s === "") return "0.00";
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, part = ""] = s.split(".");
  if (Number(whole) > FEE_MAX) return null;
  return `${Number(whole)}.${part.padEnd(2, "0")}`;
}

/**
 * The circular form. Seats come as one row per class the school has: `seats_<classId>`
 * (empty or 0 = not admitting into that class), `fee_<classId>`, `selection_<classId>`,
 * `status_<classId>` (OPEN / CLOSED) and the class's own dates `from_<classId>`, `to_<classId>`
 * (empty = the circular's; they must lie inside the circular's dates).
 * `classIds` is the list of classes the form showed (the caller loads them through `sdb`).
 */
export function parseCircularForm(f: FormData, classIds: readonly number[]): { ok: true; data: CircularInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const title = clean(f.get("title"));
  const notes = String(f.get("notes") ?? "").replace(/\r\n/g, "\n").trim();
  const sessionId = int(f.get("sessionId"));
  const applyFrom = clean(f.get("applyFrom"));
  const applyTo = clean(f.get("applyTo"));
  if ([...title].length < 2) errors.title = "required";
  else if ([...title].length > TITLE_MAX) errors.title = "long";
  if ([...notes].length > NOTES_MAX) errors.notes = "long";
  if (!sessionId) errors.sessionId = "required";
  if (!isYmd(applyFrom)) errors.applyFrom = "date";
  if (!isYmd(applyTo)) errors.applyTo = "date";
  else if (isYmd(applyFrom) && applyTo < applyFrom) errors.applyTo = "beforeFrom";

  const seats: SeatInput[] = [];
  for (const classId of classIds) {
    const raw = String(f.get(`seats_${classId}`) ?? "").trim();
    const n = raw === "" ? 0 : int(raw);
    if (n === null || n > SEATS_MAX) {
      errors[`seats_${classId}`] = "seats";
      continue;
    }
    if (n === 0) continue;
    const fee = parseFee(f.get(`fee_${classId}`));
    if (fee === null) errors[`fee_${classId}`] = "fee";
    const selection = String(f.get(`selection_${classId}`) ?? "LOTTERY") as AdmissionSelection;
    if (!(SELECTIONS as readonly string[]).includes(selection)) errors[`selection_${classId}`] = "selection";
    const own = (k: "from" | "to") => {
      const v = clean(f.get(`${k}_${classId}`));
      if (v === "") return null;
      if (!isYmd(v)) {
        errors[`${k}_${classId}`] = "date";
        return null;
      }
      if ((isYmd(applyFrom) && v < applyFrom) || (isYmd(applyTo) && v > applyTo)) errors[`${k}_${classId}`] = "outside";
      return v;
    };
    const from = own("from");
    const to = own("to");
    if (from && to && to < from && !errors[`to_${classId}`]) errors[`to_${classId}`] = "beforeFrom";
    const isOpen = String(f.get(`status_${classId}`) ?? "OPEN") !== "CLOSED";
    seats.push({ classId, seats: n, fee: fee ?? "0.00", selection, isOpen, applyFrom: from, applyTo: to });
  }
  if (seats.length === 0 && !Object.keys(errors).some((k) => k.startsWith("seats_"))) errors.seats = "noSeats";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { sessionId: sessionId!, title, notes: notes || null, applyFrom, applyTo, seats } };
}

export const circularWindow = (applyFrom: string, applyTo: string) => ({ applyFrom: dhakaDayStart(applyFrom), applyTo: dhakaDayEnd(applyTo) });

/** Where a circular stands at this moment. */
export type CircularPhase = "draft" | "upcoming" | "open" | "closed";
export function circularPhase(c: { publishedAt: Date | null; applyFrom: Date; applyTo: Date }, now: Date): CircularPhase {
  if (!c.publishedAt) return "draft";
  if (now < c.applyFrom) return "upcoming";
  if (now > c.applyTo) return "closed";
  return "open";
}

/**
 * Where one class stands: the circular's phase, narrowed by the class's own dates; a class the
 * school stopped is "stopped" while the circular would still be open or coming.
 */
export type SeatPhase = CircularPhase | "stopped";
export function seatPhase(
  c: { publishedAt: Date | null; applyFrom: Date; applyTo: Date },
  s: { isOpen: boolean; applyFrom: Date | null; applyTo: Date | null },
  now: Date,
): SeatPhase {
  const phase = circularPhase({ publishedAt: c.publishedAt, applyFrom: s.applyFrom ?? c.applyFrom, applyTo: s.applyTo ?? c.applyTo }, now);
  return !s.isOpen && (phase === "open" || phase === "upcoming") ? "stopped" : phase;
}

/** The whole circular, from its classes: open if any class is open, else coming if any is, else closed. */
export function overallPhase(c: { publishedAt: Date | null; applyFrom: Date; applyTo: Date }, seats: readonly { isOpen: boolean; applyFrom: Date | null; applyTo: Date | null }[], now: Date): CircularPhase {
  if (!c.publishedAt) return "draft";
  const each = seats.map((s) => seatPhase(c, s, now));
  if (each.includes("open")) return "open";
  if (each.includes("upcoming")) return "upcoming";
  return "closed";
}

/** "2027-0012": the session's first year and a number counting up in the school. */
export function appNo(sessionName: string, n: number): string {
  const year = /\d{4}/.exec(sessionName)?.[0] ?? sessionName.slice(0, 4);
  return `${year}-${String(n).padStart(4, "0")}`;
}

/** "২০২৭-০০১২", " 2027-12 " → "2027-0012"; anything else → null. */
export function normalizeAppNo(v: string): string | null {
  const m = /^(\d{4})-?(\d{1,6})$/.exec(toEnglishDigits(v).replace(/\s/g, ""));
  return m ? `${m[1]}-${m[2].padStart(4, "0")}` : null;
}

// ── The parents' application ───────────────────────────────────────────

const optional = (max: number) => z.string().trim().max(max, { message: "long" }).transform((s) => s || null);
const person = z.string().transform((s) => s.trim().replace(/\s+/g, " ")).pipe(z.string().min(2, { message: "personName" }).max(100, { message: "personName" }));

export const ApplicationInput = z.object({
  seatId: z.coerce.number({ message: "seatId" }).int({ message: "seatId" }).positive({ message: "seatId" }),
  nameBn,
  nameEn,
  dateOfBirth: z.string().trim().refine(isYmd, { message: "dateOfBirth" }),
  gender: z.enum(GENDERS, { message: "gender" }),
  religion: z.enum(RELIGIONS, { message: "religion" }),
  // required here: it is how the school tells one child from another
  birthRegNo: birthRegNo.refine((s) => s !== null, { message: "birthRegNoRequired" }).transform((s) => s!),
  prevSchool: optional(150),
  prevClass: optional(50),
  fatherName: person,
  motherName: person,
  guardianRelation: z.enum(RELATIONS, { message: "relation" }),
  phone: bdPhone,
  address: z.string().trim().min(5, { message: "address" }).max(300, { message: "address" }),
});
export type ApplicationInput = z.infer<typeof ApplicationInput>;

export const APPLICATION_KEYS = ["seatId", "nameBn", "nameEn", "dateOfBirth", "gender", "religion", "birthRegNo", "prevSchool", "prevClass", "fatherName", "motherName", "guardianRelation", "phone", "address"] as const;

/** The form, plus the date of birth checked against today (a child is at least 2 and under 25). */
export function parseApplicationForm(f: FormData, now: Date): { ok: true; data: ApplicationInput } | { ok: false; errors: Record<string, string> } {
  const raw = Object.fromEntries(APPLICATION_KEYS.map((k) => [k, String(f.get(k) ?? "")]));
  const r = ApplicationInput.safeParse(raw);
  const errors: Record<string, string> = {};
  if (!r.success) for (const i of r.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
  const dob = raw.dateOfBirth.trim();
  if (!errors.dateOfBirth && isYmd(dob)) {
    const today = toDhakaYmd(now);
    const age = Number(today.slice(0, 4)) - Number(dob.slice(0, 4)) - (today.slice(5) < dob.slice(5) ? 1 : 0);
    if (age < 2 || age >= 25) errors.dateOfBirth = "age";
  }
  return Object.keys(errors).length || !r.success ? { ok: false, errors } : { ok: true, data: r.data };
}

/** The honeypot: a field hidden from people. A bot fills it; then nothing is saved. */
export const HONEYPOT = "website";
export const isBot = (f: FormData) => String(f.get(HONEYPOT) ?? "") !== "";
