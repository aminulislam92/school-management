// Online admission (T6.9): the rules of the circular form and the parents' application form,
// with no database, so forms import them and the rules have unit tests.
//
// A circular is the school's admission notice for one session: dates, notes, and one row per
// class it admits into: how many seats, the application fee (৳, 0 = free) and how children
// are chosen (LOTTERY or an admission EXAM). It is a draft until published; parents can apply
// from the first moment of applyFrom to the last moment of applyTo (Dhaka days).
import type { AdmissionSelection, Level } from "@prisma/client";
import { z } from "zod";
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";
import { dhakaDayEnd, dhakaDayStart, isYmd, toDhakaYmd } from "@/lib/dates";
import { PLACE_PARTS, PlaceInput } from "@/lib/geo/place-schema";
import { checkElectives, type ElectiveRule, type Offered } from "@/server/services/electives";
import { bdPhone, birthRegNo, GENDERS, nameBn, nameEn, nid, RELATIONS, RELIGIONS } from "@/server/students/admission-schema";

export const SELECTIONS = ["LOTTERY", "EXAM", "MERIT"] as const satisfies readonly AdmissionSelection[];
/** Education boards for the SSC (and equivalent) result asked in class 11 forms. */
export const SSC_BOARDS = ["DHAKA", "RAJSHAHI", "CUMILLA", "JASHORE", "CHATTOGRAM", "BARISHAL", "SYLHET", "DINAJPUR", "MYMENSINGH", "MADRASAH", "TECHNICAL"] as const;
export const AGE_MAX = 25;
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
export type SeatInput = { classId: number; seats: number; fee: string; selection: AdmissionSelection; isOpen: boolean; applyFrom: string | null; applyTo: string | null; minAge: number | null; maxAge: number | null };
export type CircularInput = { sessionId: number; title: string; notes: string | null; applyFrom: string; applyTo: string; ageOn: string | null; seats: SeatInput[] };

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
 * (empty = the circular's; they must lie inside the circular's dates), and the age limits
 * `minAge_<classId>`, `maxAge_<classId>` (completed years on `ageOn`, empty = no limit).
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
  const ageOn = clean(f.get("ageOn"));
  if (ageOn !== "" && !isYmd(ageOn)) errors.ageOn = "date";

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
    const age = (k: "minAge" | "maxAge") => {
      const raw = String(f.get(`${k}_${classId}`) ?? "").trim();
      if (raw === "") return null;
      const a = int(raw);
      if (a === null || a > AGE_MAX) errors[`${k}_${classId}`] = "age";
      return a;
    };
    const minAge = age("minAge");
    const maxAge = age("maxAge");
    if (minAge !== null && maxAge !== null && maxAge < minAge && !errors[`maxAge_${classId}`]) errors[`maxAge_${classId}`] = "ageOrder";
    seats.push({ classId, seats: n, fee: fee ?? "0.00", selection, isOpen, applyFrom: from, applyTo: to, minAge, maxAge });
  }
  if (seats.length === 0 && !Object.keys(errors).some((k) => k.startsWith("seats_"))) errors.seats = "noSeats";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { sessionId: sessionId!, title, notes: notes || null, applyFrom, applyTo, ageOn: ageOn || null, seats } };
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

/**
 * What the printed application's barcode holds: digits only (Code 128 packs two in a bar, so the
 * bars are wider and a phone or a cheap scanner reads them), with an "8" in front so it is never
 * taken for a student code ("2026-0001" prints as "20260001") or a receipt ("9…"):
 * "2027-0012" → "820270012".
 */
export const applicationBarcodeText = (no: string) => (/^\d{4}-\d+$/.test(no) ? `8${no.replace("-", "")}` : no);

/** "২০২৭-০০১২", " 2027-12 ", the barcode "820270012" → "2027-0012"; anything else → null. */
export function normalizeAppNo(v: string): string | null {
  const clean = toEnglishDigits(v).replace(/\s/g, "");
  const code = /^8((?:19|20)\d{2})(\d{4,6})$/.exec(clean); // a USB scanner types the barcode into the box
  if (code) return `${code[1]}-${code[2]}`;
  const m = /^(\d{4})-?(\d{1,6})$/.exec(clean);
  return m ? `${m[1]}-${m[2].padStart(4, "0")}` : null;
}

// ── The parents' application ───────────────────────────────────────────

const optional = (max: number) => z.string().trim().max(max, { message: "long" }).transform((s) => s || null);
const person = z.string().transform((s) => s.trim().replace(/\s+/g, " ")).pipe(z.string().min(2, { message: "personName" }).max(100, { message: "personName" }));
const yes = z.string().transform((v) => v === "on" || v === "1" || v === "true");
const optionalPhone = z.string().transform((s, ctx) => {
  if (!s.trim()) return null;
  const phone = normalizeBdPhone(s);
  if (!phone) {
    ctx.addIssue({ code: "custom", message: "phone" });
    return z.NEVER;
  }
  return phone;
});

/** The child's photo as the form sends it: a JPEG the browser made smaller (src/app/admission/_components/photo-pick.tsx). */
export const PHOTO_PREFIX = "data:image/jpeg;base64,";
export const PHOTO_MAX_CHARS = 700_000; // ≈ 500 KB of JPEG; the browser sends ~60 KB
const photo = z.string().refine((s) => s.startsWith(PHOTO_PREFIX) && s.length <= PHOTO_MAX_CHARS && /^[A-Za-z0-9+/]+=*$/.test(s.slice(PHOTO_PREFIX.length)), { message: "photo" });

// One address (src/lib/geo/place-schema.ts): picked from the country's list down to the union.


export const ApplicationInput = z
  .object({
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
    photo,
    fatherName: person,
    fatherNameEn: nameEn,
    fatherPhone: optionalPhone,
    fatherNid: nid,
    fatherOccupation: optional(80),
    fatherDead: yes,
    motherName: person,
    motherNameEn: nameEn,
    motherPhone: optionalPhone,
    motherNid: nid,
    motherOccupation: optional(80),
    motherDead: yes,
    guardianRelation: z.enum(RELATIONS, { message: "relation" }),
    guardianName: optional(100),
    guardianLabel: optional(40),
    guardianNid: nid,
    guardianOccupation: optional(80),
    phone: bdPhone,
    present: PlaceInput,
    sameAddress: yes,
    permanent: PlaceInput.nullable(),
  })
  .superRefine((a, ctx) => {
    const add = (path: string, message: string) => ctx.addIssue({ code: "custom", message, path: [path] });
    if ((a.guardianRelation === "FATHER" && a.fatherDead) || (a.guardianRelation === "MOTHER" && a.motherDead)) add("guardianRelation", "deadGuardian");
    // a living parent's NID and work, and the guardian's when it's someone else: the school's
    // register and the board's registration need them
    for (const who of ["father", "mother"] as const) {
      if (a[`${who}Dead`]) continue;
      if (!a[`${who}Nid`]) add(`${who}Nid`, "nidRequired");
      if (!a[`${who}Occupation`]) add(`${who}Occupation`, "occupationRequired");
    }
    if (a.guardianRelation === "OTHER") {
      if (!a.guardianName || [...a.guardianName].length < 2) add("guardianName", "personName");
      if (!a.guardianLabel) add("guardianLabel", "guardianLabel");
      if (!a.guardianNid) add("guardianNid", "nidRequired");
      if (!a.guardianOccupation) add("guardianOccupation", "occupationRequired");
    }
    if (!a.sameAddress && !a.permanent) add("permanent.division", "division");
  })
  // what doesn't apply is dropped: the guardian parent's phone is `phone`; a parent who has died has no phone, NID or work
  .transform(({ sameAddress, ...a }) => {
    const father = a.fatherDead ? { fatherPhone: null, fatherNid: null, fatherOccupation: null } : a.guardianRelation === "FATHER" ? { fatherPhone: null } : {};
    const mother = a.motherDead ? { motherPhone: null, motherNid: null, motherOccupation: null } : a.guardianRelation === "MOTHER" ? { motherPhone: null } : {};
    const other = a.guardianRelation === "OTHER" ? {} : { guardianName: null, guardianLabel: null, guardianNid: null, guardianOccupation: null };
    return { ...a, ...father, ...mother, ...other, permanent: sameAddress ? null : a.permanent };
  });
export type ApplicationInput = z.infer<typeof ApplicationInput>;

export const PARENT_KEYS = [
  "fatherName", "fatherNameEn", "fatherPhone", "fatherNid", "fatherOccupation", "fatherDead",
  "motherName", "motherNameEn", "motherPhone", "motherNid", "motherOccupation", "motherDead",
  "guardianRelation", "guardianName", "guardianLabel", "guardianNid", "guardianOccupation", "phone",
] as const;
export const ADDRESS_KEYS = [...PLACE_PARTS.map((k) => `present.${k}`), "sameAddress", ...PLACE_PARTS.map((k) => `permanent.${k}`)] as const;
export const APPLICATION_KEYS = ["seatId", "nameBn", "nameEn", "dateOfBirth", "gender", "religion", "birthRegNo", "prevSchool", "prevClass", "photo", ...PARENT_KEYS, ...ADDRESS_KEYS] as const;

/** The form, plus the date of birth checked against today (a child is at least 2 and under 25). Error keys are field names ("present.union"). */
export function parseApplicationForm(f: FormData, now: Date): { ok: true; data: ApplicationInput } | { ok: false; errors: Record<string, string> } {
  const raw: Record<string, string> = Object.fromEntries(APPLICATION_KEYS.map((k) => [k, String(f.get(k) ?? "")]));
  const place = (side: "present" | "permanent") => Object.fromEntries(PLACE_PARTS.map((k) => [k, raw[`${side}.${k}`]]));
  const same = raw.sameAddress === "on";
  const r = ApplicationInput.safeParse({ ...raw, present: place("present"), permanent: same ? null : place("permanent") });
  const errors: Record<string, string> = {};
  if (!r.success) for (const i of r.error.issues) errors[i.path.length ? i.path.map(String).join(".") : "form"] ??= i.message;
  // the boxes asked only in some cases (a living parent, someone else as guardian), judged even
  // when other boxes are wrong (zod's own check above runs only once the rest is right), so the
  // parent sees every empty box at once
  const empty = (k: string) => !raw[k].trim();
  for (const who of ["father", "mother"] as const) {
    if (raw[`${who}Dead`] === "on") continue;
    if (empty(`${who}Nid`)) errors[`${who}Nid`] ??= "nidRequired";
    if (empty(`${who}Occupation`)) errors[`${who}Occupation`] ??= "occupationRequired";
  }
  if (raw.guardianRelation === "OTHER") {
    if (empty("guardianName")) errors.guardianName ??= "personName";
    if (empty("guardianLabel")) errors.guardianLabel ??= "guardianLabel";
    if (empty("guardianNid")) errors.guardianNid ??= "nidRequired";
    if (empty("guardianOccupation")) errors.guardianOccupation ??= "occupationRequired";
  }
  const dob = raw.dateOfBirth.trim();
  if (!errors.dateOfBirth && isYmd(dob)) {
    const today = toDhakaYmd(now);
    const age = Number(today.slice(0, 4)) - Number(dob.slice(0, 4)) - (today.slice(5) < dob.slice(5) ? 1 : 0);
    if (age < 2 || age >= 25) errors.dateOfBirth = "age";
  }
  return Object.keys(errors).length || !r.success ? { ok: false, errors } : { ok: true, data: r.data };
}

// ── What each class's form asks ────────────────────────────────────────

/** What the form needs for a class (from its level, order and groups). */
export type FormNeeds = { prevSchool: boolean; group: boolean; ssc: boolean };
export function formNeeds(c: { level: Level; order: number; hasGroups: boolean }): FormNeeds {
  return {
    prevSchool: c.level !== "PRE_PRIMARY" && c.order > 4, // above class One the child comes from a school
    group: c.hasGroups, // 9-12
    ssc: c.level === "HIGHER_SECONDARY", // 11-12
  };
}

/** Completed years on a day ("2020-05-14" on "2027-01-01" → 6). */
export function ageOn(dob: string, day: string): number {
  return Number(day.slice(0, 4)) - Number(dob.slice(0, 4)) - (day.slice(5) < dob.slice(5) ? 1 : 0);
}

// T10.9: the subjects as one comma list ("12,15": the boxes keep it in one hidden field, so a draft
// keeps it too) and the 4th
export const EXTRA_KEYS = ["groupId", "sscRoll", "sscRegNo", "sscBoard", "sscYear", "sscGpa", "electiveSubjectIds", "optionalSubjectId"] as const;
export type RawExtras = Record<(typeof EXTRA_KEYS)[number], string>;
/** The class-dependent fields as typed (classRules cleans them). */
export const rawExtras = (f: FormData) => Object.fromEntries(EXTRA_KEYS.map((k) => [k, String(f.get(k) ?? "")])) as RawExtras;
export type ClassExtras = {
  groupId: number | null; sscRoll: string | null; sscRegNo: string | null; sscBoard: string | null; sscYear: number | null; sscGpa: string | null;
  electiveSubjectIds: number[] | null; optionalSubjectId: number | null;
};
/** T10.9: what a child of this class may choose, by the group asked for (services/electives.ts offerFor); null = nothing to choose. */
export type SubjectsFor = (groupId: number | null) => { offered: readonly Offered[]; rule: ElectiveRule | null } | null;

/**
 * The class's own rules on a parsed application: the age limits on `day`, the previous school,
 * the group (one of `groupIds`) and the SSC result. Fields the class doesn't ask are dropped.
 */
export function classRules(
  typed: RawExtras,
  input: ApplicationInput,
  rule: { needs: FormNeeds; minAge: number | null; maxAge: number | null; day: string; groupIds: readonly number[]; thisYear: number; subjectsFor?: SubjectsFor },
): { ok: true; extras: ClassExtras } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const raw = Object.fromEntries(EXTRA_KEYS.map((k) => [k, toEnglishDigits(typed[k] ?? "").trim()])) as RawExtras;
  const age = ageOn(input.dateOfBirth, rule.day);
  if ((rule.minAge !== null && age < rule.minAge) || (rule.maxAge !== null && age > rule.maxAge)) errors.dateOfBirth = "ageLimit";
  if (rule.needs.prevSchool) {
    if (!input.prevSchool) errors.prevSchool = "required";
    if (!input.prevClass) errors.prevClass = "required";
  }
  const extras: ClassExtras = { groupId: null, sscRoll: null, sscRegNo: null, sscBoard: null, sscYear: null, sscGpa: null, electiveSubjectIds: null, optionalSubjectId: null };
  if (rule.needs.group) {
    const g = Number(raw.groupId);
    if (rule.groupIds.includes(g)) extras.groupId = g;
    else errors.groupId = "groupId";
  }
  if (rule.needs.ssc) {
    if (/^\d{4,10}$/.test(raw.sscRoll)) extras.sscRoll = raw.sscRoll;
    else errors.sscRoll = "sscRoll";
    if (/^\d{6,12}$/.test(raw.sscRegNo)) extras.sscRegNo = raw.sscRegNo;
    else errors.sscRegNo = "sscRegNo";
    if ((SSC_BOARDS as readonly string[]).includes(raw.sscBoard)) extras.sscBoard = raw.sscBoard;
    else errors.sscBoard = "sscBoard";
    const y = Number(raw.sscYear);
    if (/^\d{4}$/.test(raw.sscYear) && y <= rule.thisYear && y >= rule.thisYear - 3) extras.sscYear = y;
    else errors.sscYear = "sscYear";
    const gpa = /^([1-5])(\.\d{1,2})?$/.exec(raw.sscGpa);
    if (gpa && Number(raw.sscGpa) <= 5) extras.sscGpa = Number(raw.sscGpa).toFixed(2);
    else errors.sscGpa = "sscGpa";
  }
  // T10.9: the elective and 4th subjects, required where the class (and group) offers any, by the
  // same rules as admission (how many, 4th-only, the 4th's main subject). Judged once the group is right.
  const subjects = errors.groupId ? null : rule.subjectsFor?.(extras.groupId) ?? null;
  if (subjects && subjects.offered.length > 0) {
    const c = checkSubjectChoice(raw.electiveSubjectIds, raw.optionalSubjectId, subjects);
    if (!c.ok) Object.assign(errors, c.errors);
    else {
      extras.electiveSubjectIds = c.electiveSubjectIds;
      extras.optionalSubjectId = c.optionalSubjectId;
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, extras };
}

/**
 * T10.9/T10.10: a choice of subjects ("12,15" and the 4th) against what the class and group offer,
 * by the admission rules — the parent's form and the office's change judge it the same way.
 */
export function checkSubjectChoice(
  rawIds: string,
  rawFourth: string,
  subjects: { offered: readonly Offered[]; rule: ElectiveRule | null },
): { ok: true; electiveSubjectIds: number[]; optionalSubjectId: number | null } | { ok: false; errors: Record<string, string> } {
  const chosen = [...new Set(toEnglishDigits(rawIds).split(",").map((x) => x.trim()).filter(Boolean))].map(Number);
  const f = toEnglishDigits(rawFourth).trim();
  const fourth = f ? Number(f) : null;
  if (chosen.length === 0) return { ok: false, errors: { electiveSubjectIds: "subjectsRequired" } };
  if (chosen.some((id) => !subjects.offered.some((o) => o.id === id)) || (fourth !== null && !Number.isInteger(fourth))) return { ok: false, errors: { electiveSubjectIds: "subjectOffered" } };
  const w = checkElectives(chosen, fourth, subjects.offered, subjects.rule);
  if (w) return { ok: false, errors: { [w.field === "electives" ? "electiveSubjectIds" : "optionalSubjectId"]: w.code } };
  return { ok: true, electiveSubjectIds: chosen, optionalSubjectId: fourth };
}

/** The honeypot: a field hidden from people. A bot fills it; then nothing is saved. */
export const HONEYPOT = "website";
export const isBot = (f: FormData) => String(f.get(HONEYPOT) ?? "") !== "";

// ── The form in steps ──────────────────────────────────────────────────

/** The steps a parent goes through: the SSC step only for a class that asks it; review last. */
export type ApplyStep = "class" | "child" | "ssc" | "parents" | "address" | "review";
export const applySteps = (needs: FormNeeds | null): ApplyStep[] => ["class", "child", ...(needs?.ssc ? (["ssc"] as const) : []), "parents", "address", "review"];
export const STEP_FIELDS: Record<Exclude<ApplyStep, "review">, readonly string[]> = {
  class: ["seatId"],
  child: ["photo", "nameBn", "nameEn", "dateOfBirth", "birthRegNo", "gender", "religion", "prevSchool", "prevClass", "groupId", "electiveSubjectIds", "optionalSubjectId"],
  ssc: ["sscRoll", "sscRegNo", "sscBoard", "sscYear", "sscGpa"],
  parents: PARENT_KEYS,
  address: ADDRESS_KEYS,
};
/** The first step that holds one of these errors (where a failed save sends the parent back). */
export const stepOf = (errors: Record<string, string>, steps: readonly ApplyStep[]): ApplyStep | null =>
  steps.find((s) => s !== "review" && STEP_FIELDS[s].some((k) => k in errors)) ?? null;

/**
 * One step's errors, by the same rules the server uses (the base form and the class's rules),
 * so "Next" stops where the server would. Fields of later steps aren't judged yet.
 */
export function checkStep(
  f: FormData,
  step: ApplyStep,
  rule: { needs: FormNeeds; minAge: number | null; maxAge: number | null; day: string; groupIds: readonly number[]; subjectsFor?: SubjectsFor } | null,
  now: Date,
): Record<string, string> {
  if (step === "review") return {};
  const p = parseApplicationForm(f, now);
  const errors: Record<string, string> = p.ok ? {} : { ...p.errors };
  if (rule) {
    const dob = String(f.get("dateOfBirth") ?? "").trim();
    const partial = { dateOfBirth: isYmd(dob) ? dob : "", prevSchool: String(f.get("prevSchool") ?? "").trim() || null, prevClass: String(f.get("prevClass") ?? "").trim() || null } as ApplicationInput;
    const r = classRules(rawExtras(f), partial, { ...rule, thisYear: Number(toDhakaYmd(now).slice(0, 4)) });
    if (!r.ok) for (const [k, v] of Object.entries(r.errors)) if (k !== "dateOfBirth" || partial.dateOfBirth) errors[k] ??= v;
  }
  return Object.fromEntries(Object.entries(errors).filter(([k]) => STEP_FIELDS[step].includes(k)));
}

// ── The admission test (EXAM classes) ─────────────────────────────────

/**
 * When and where the test is, as the office types it: date and time from the browser's
 * datetime-local box ("2026-12-05T10:00", Dhaka time), the place, and what to bring (one rule a line).
 */
export const ExamScheduleInput = z.object({
  examAt: z
    .string()
    .trim()
    .refine((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) && isYmd(s.slice(0, 10)) && Number(s.slice(11, 13)) < 24 && Number(s.slice(14)) < 60, { message: "examAt" })
    .transform((s) => new Date(`${s}:00.000+06:00`)),
  examPlace: z.string().transform((s) => s.trim().replace(/\s+/g, " ")).pipe(z.string().min(2, { message: "examPlace" }).max(200, { message: "examPlace" })),
  examNote: z.string().transform((s) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join("\n")).pipe(z.string().max(1000, { message: "examNote" })).transform((s) => s || null),
});
export type ExamScheduleInput = z.infer<typeof ExamScheduleInput>;

/** "2026-12-05T10:00" for the datetime-local box, in Dhaka time. */
export const dhakaLocalInput = (d: Date) => new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 16);
