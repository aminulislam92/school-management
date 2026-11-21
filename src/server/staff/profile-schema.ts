// The staff profile (PDS, T11.1): the forms' rules, with no database, so client forms may import it.
// Every part has its own form and its own save: personal, job, bank, and the rows of exams passed,
// trainings and earlier jobs. Dates are "YYYY-MM-DD"; Bangla digits are fine everywhere. The
// checks that need today (a birth date in the future, joining before 16) take it as an argument.
import type { BloodGroup, EduResultKind, EmploymentType, Gender, MaritalStatus, Religion, StaffDocKind } from "@prisma/client";
import { z } from "zod";
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";
import { isYmd } from "@/lib/dates";
import { placeFromForm, PlaceInput } from "@/lib/geo/place-schema";
import { BLOOD_GROUPS, digitsOnly, GENDERS, nid, RELIGIONS } from "@/server/students/admission-schema";

export { BLOOD_GROUPS, GENDERS, RELIGIONS };
export const MARITAL = ["SINGLE", "MARRIED", "WIDOWED", "DIVORCED"] as const satisfies readonly MaritalStatus[];
export const EMPLOYMENT = ["PERMANENT", "TEMPORARY", "PART_TIME", "GUEST"] as const satisfies readonly EmploymentType[];
export const RESULT_KINDS = ["DIVISION", "CLASS", "GPA", "CGPA", "OTHER"] as const satisfies readonly EduResultKind[];
export const STAFF_DOC_KINDS = ["CERTIFICATE", "NID", "APPOINTMENT", "MPO", "NTRCA", "OTHER"] as const satisfies readonly StaffDocKind[];
/** Offered in the exam box (any text is allowed). */
export const EXAM_NAMES = ["SSC", "দাখিল", "HSC", "আলিম", "ডিপ্লোমা", "স্নাতক (সম্মান)", "স্নাতক (পাস)", "ফাজিল", "স্নাতকোত্তর", "কামিল", "B.Ed", "M.Ed", "BPEd", "MPhil", "PhD"] as const;
/** Rows of one kind a profile keeps at most. */
export const MAX_ROWS = 30;
/** Nobody starts work before this age. */
export const MIN_WORK_AGE = 16;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const text = (max: number, message: string) => z.string().transform(clean).pipe(z.string().max(max, { message }));
const optionalText = (max: number, message: string) => text(max, message).transform((s) => s || null);
const requiredText = (min: number, max: number, message: string) => z.string().transform(clean).pipe(z.string().min(min, { message }).max(max, { message }));
const optionalDate = (message: string) =>
  z.string().transform((s) => toEnglishDigits(s.trim())).refine((s) => s === "" || isYmd(s), { message }).transform((s) => s || null);
const requiredDate = (message: string) => z.string().transform((s) => toEnglishDigits(s.trim())).refine(isYmd, { message });
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z.string().transform((v) => (v === "" ? null : v)).pipe(z.enum(values, { message }).nullable());
const optionalInt = (min: number, max: number, message: string) =>
  z.string().transform((s) => digitsOnly(s)).refine((s) => s === "" || (/^\d+$/.test(s) && Number(s) >= min && Number(s) <= max), { message }).transform((s) => (s ? Number(s) : null));
const optionalPhone = z.string().transform((s, ctx) => {
  if (!s.trim()) return null;
  const p = normalizeBdPhone(s);
  if (!p) {
    ctx.addIssue({ code: "custom", message: "phone" });
    return z.NEVER;
  }
  return p;
});

const yearOf = (ymd: string) => Number(ymd.slice(0, 4));
const addYearsTo = (ymd: string, n: number) => `${yearOf(ymd) + n}${ymd.slice(4)}`;

// ── Personal ───────────────────────────────────────────────────────────

export const PersonalInput = z
  .object({
    fatherName: optionalText(100, "name"),
    motherName: optionalText(100, "name"),
    dateOfBirth: optionalDate("date"),
    gender: optionalEnum(GENDERS, "gender"),
    religion: optionalEnum(RELIGIONS, "religion"),
    bloodGroup: optionalEnum(BLOOD_GROUPS, "bloodGroup"),
    maritalStatus: optionalEnum(MARITAL, "maritalStatus"),
    nid: z.string().default("").pipe(nid),
    // e-TIN: 12 digits
    tin: z.string().transform(digitsOnly).refine((s) => s === "" || /^\d{12}$/.test(s), { message: "tin" }).transform((s) => s || null),
  });
export type PersonalInput = z.infer<typeof PersonalInput>;

/** The contact a staff member may change themselves (with the office's approval, T11.5). */
export const ContactInput = z
  .object({
    emergencyName: optionalText(100, "name"),
    emergencyRelation: optionalText(50, "relation"),
    emergencyPhone: optionalPhone,
  })
  .superRefine((c, ctx) => {
    // a name without a number (or the other way) is no help in an emergency
    if (!!c.emergencyName !== !!c.emergencyPhone) ctx.addIssue({ code: "custom", path: [c.emergencyName ? "emergencyPhone" : "emergencyName"], message: "emergencyBoth" });
  });
export type ContactInput = z.infer<typeof ContactInput>;

/** T11.5: what a staff member may ask to change about how to reach them: the mobile (their login too), the e-mail, the emergency contact. */
export const SelfContactInput = z
  .object({
    phone: z.string().transform((x, ctx) => {
      const p = normalizeBdPhone(x);
      if (!p) {
        ctx.addIssue({ code: "custom", message: "phone" });
        return z.NEVER;
      }
      return p;
    }),
    email: z.string().trim().toLowerCase().max(120, { message: "email" }).refine((x) => !x || z.email().safeParse(x).success, { message: "email" }).transform((x) => x || null),
    emergencyName: optionalText(100, "name"),
    emergencyRelation: optionalText(50, "relation"),
    emergencyPhone: optionalPhone,
  })
  .superRefine((c, ctx) => {
    if (!!c.emergencyName !== !!c.emergencyPhone) ctx.addIssue({ code: "custom", path: [c.emergencyName ? "emergencyPhone" : "emergencyName"], message: "emergencyBoth" });
  });
export type SelfContactInput = z.infer<typeof SelfContactInput>;

/** A staff member's change requests waiting at once, at most. */
export const MAX_PENDING_CHANGES = 10;

export const AddressInput = z
  .object({
    presentAddress: optionalText(300, "address"),
    permanentAddress: optionalText(300, "address"),
    sameAddress: z.boolean().default(false),
    present: PlaceInput.nullable().default(null),
    permanent: PlaceInput.nullable().default(null),
  })
  .transform(({ sameAddress, ...s }) => ({ ...s, permanentAddress: sameAddress ? s.presentAddress : s.permanentAddress, permanent: sameAddress ? s.present : s.permanent }));
export type AddressInput = z.infer<typeof AddressInput>;

export function addressFromForm(f: FormData) {
  return addressFromRaw(Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)])));
}

/** The same from the form's fields as plain strings (a change request keeps them so). */
export function addressFromRaw(raw: Record<string, string>) {
  const s = (k: string) => raw[k] ?? "";
  const same = raw.sameAddress === "on";
  return AddressInput.safeParse({
    presentAddress: s("presentAddress"), permanentAddress: s("permanentAddress"), sameAddress: same,
    present: placeFromForm(s, "present."), permanent: same ? null : placeFromForm(s, "permanent."),
  });
}

// ── Job ────────────────────────────────────────────────────────────────

export const JobInput = z.object({
  employmentType: optionalEnum(EMPLOYMENT, "employmentType"),
  firstJoiningDate: optionalDate("date"),
  retirementDate: optionalDate("date"),
  // teachers only (the save drops them for other staff): the subject is checked against this school's in the service
  mainSubjectId: optionalInt(1, 2_147_483_647, "mainSubject"),
  mpo: z.boolean().default(false),
  mpoDate: optionalDate("date"),
  ntrcaRegNo: z.string().transform((s) => toEnglishDigits(clean(s)).toUpperCase()).refine((s) => s === "" || /^[A-Z0-9/-]{4,30}$/.test(s), { message: "ntrcaRegNo" }).transform((s) => s || null),
  ntrcaYear: optionalInt(2005, 2100, "year"),
  ntrcaSubject: optionalText(80, "subject"),
});
export type JobInput = z.infer<typeof JobInput>;

/** Teachers keep these; other staff never do. */
export const TEACHER_ONLY = ["mainSubjectId", "mpo", "mpoDate", "ntrcaRegNo", "ntrcaYear", "ntrcaSubject"] as const;

export function forCategory(job: JobInput, category: "TEACHER" | "STAFF"): JobInput {
  return category === "TEACHER" ? job : { ...job, mainSubjectId: null, mpo: false, mpoDate: null, ntrcaRegNo: null, ntrcaYear: null, ntrcaSubject: null };
}

/**
 * The dates against each other and today; field → error code. `joiningDate` is the day they
 * joined this school (the main staff form).
 */
export function dateProblems(
  d: { dateOfBirth: string | null; firstJoiningDate: string | null; joiningDate: string | null; mpoDate: string | null; retirementDate: string | null; ntrcaYear: number | null },
  today: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (d.dateOfBirth) {
    if (d.dateOfBirth > addYearsTo(today, -MIN_WORK_AGE)) out.dateOfBirth = "tooYoung";
    else if (d.dateOfBirth < addYearsTo(today, -100)) out.dateOfBirth = "date";
  }
  const workFrom = d.dateOfBirth ? addYearsTo(d.dateOfBirth, MIN_WORK_AGE) : null;
  for (const k of ["firstJoiningDate", "mpoDate"] as const) {
    const v = d[k];
    if (!v) continue;
    if (v > today) out[k] = "future";
    else if (workFrom && v < workFrom) out[k] = "beforeWorkAge";
  }
  if (d.firstJoiningDate && d.joiningDate && d.firstJoiningDate > d.joiningDate) out.firstJoiningDate = "afterJoining";
  if (d.mpoDate && d.firstJoiningDate && d.mpoDate < d.firstJoiningDate && !out.mpoDate) out.mpoDate = "beforeFirstJob";
  if (d.retirementDate && d.dateOfBirth && d.retirementDate <= d.dateOfBirth) out.retirementDate = "date";
  if (d.retirementDate && d.joiningDate && d.retirementDate < d.joiningDate) out.retirementDate = "beforeJoining";
  if (d.ntrcaYear && d.ntrcaYear > yearOf(today)) out.ntrcaYear = "future";
  return out;
}

// ── Bank (the office only; the number is sealed when saved) ─────────────

export const BankInput = z
  .object({
    bankName: optionalText(80, "bankName"),
    bankBranch: optionalText(80, "bankBranch"),
    // the 9-digit routing number of the branch
    bankRouting: z.string().transform(digitsOnly).refine((s) => s === "" || /^\d{9}$/.test(s), { message: "routing" }).transform((s) => s || null),
    bankAccountName: optionalText(100, "name"),
    // empty keeps the saved number (it is never shown again in full)
    bankAccountNo: z.string().transform(digitsOnly).refine((s) => s === "" || /^\d{8,20}$/.test(s), { message: "accountNo" }).transform((s) => s || null),
    clearAccount: z.boolean().default(false),
  })
  .superRefine((b, ctx) => {
    if (b.bankAccountNo && !b.bankName) ctx.addIssue({ code: "custom", path: ["bankName"], message: "required" });
  });
export type BankInput = z.infer<typeof BankInput>;

/** "0200012345678" → "5678": what the pages show. */
export const last4 = (accountNo: string) => accountNo.slice(-4);
export const maskedAccount = (lastFour: string | null) => (lastFour ? `••••${lastFour}` : null);

// ── Rows: exams passed, trainings, earlier jobs ─────────────────────────

/** A result as typed, checked for its kind: বিভাগ / শ্রেণি 1–3, GPA 1.00–5.00, CGPA up to 4 or 5. */
export function checkResult(kind: EduResultKind, raw: string, outOf: number | null): { ok: true; result: string; outOf: number | null } | { ok: false; error: string } {
  const v = toEnglishDigits(raw.trim());
  switch (kind) {
    case "DIVISION":
    case "CLASS":
      return /^[123]$/.test(v) ? { ok: true, result: v, outOf: null } : { ok: false, error: "division" };
    case "GPA": {
      if (!/^\d(\.\d{1,2})?$/.test(v) || Number(v) < 1 || Number(v) > 5) return { ok: false, error: "gpa" };
      return { ok: true, result: Number(v).toFixed(2), outOf: null };
    }
    case "CGPA": {
      if (outOf !== 4 && outOf !== 5) return { ok: false, error: "outOf" };
      if (!/^\d(\.\d{1,2})?$/.test(v) || Number(v) <= 0 || Number(v) > outOf) return { ok: false, error: "cgpa" };
      return { ok: true, result: Number(v).toFixed(2), outOf };
    }
    default:
      return v && [...v].length <= 20 ? { ok: true, result: clean(raw), outOf: null } : { ok: false, error: "result" };
  }
}

export const EducationInput = z
  .object({
    exam: requiredText(2, 60, "exam"),
    institution: requiredText(2, 120, "institution"),
    subject: optionalText(80, "subject"),
    year: z.string().transform(digitsOnly).refine((s) => /^\d{4}$/.test(s) && Number(s) >= 1950 && Number(s) <= 2100, { message: "year" }).transform(Number),
    resultKind: z.enum(RESULT_KINDS, { message: "resultKind" }),
    result: z.string(),
    outOf: optionalInt(4, 5, "outOf"),
  })
  .transform((e, ctx) => {
    const r = checkResult(e.resultKind, e.result, e.outOf);
    if (!r.ok) {
      ctx.addIssue({ code: "custom", path: [r.error === "outOf" ? "outOf" : "result"], message: r.error });
      return z.NEVER;
    }
    return { ...e, result: r.result, outOf: r.outOf };
  });
export type EducationInput = z.infer<typeof EducationInput>;

export const TrainingInput = z
  .object({
    title: requiredText(2, 150, "title"),
    organizer: optionalText(150, "organizer"),
    fromDate: optionalDate("date"),
    toDate: optionalDate("date"),
    days: optionalInt(1, 3650, "days"),
  })
  .superRefine((t, ctx) => {
    if (t.fromDate && t.toDate && t.toDate < t.fromDate) ctx.addIssue({ code: "custom", path: ["toDate"], message: "beforeFrom" });
    if (t.toDate && !t.fromDate) ctx.addIssue({ code: "custom", path: ["fromDate"], message: "required" });
  });
export type TrainingInput = z.infer<typeof TrainingInput>;

export const ExperienceInput = z
  .object({
    institution: requiredText(2, 150, "institution"),
    designation: requiredText(2, 80, "designation"),
    fromDate: requiredDate("date"),
    toDate: optionalDate("date"),
  })
  .superRefine((x, ctx) => {
    if (x.toDate && x.toDate < x.fromDate) ctx.addIssue({ code: "custom", path: ["toDate"], message: "beforeFrom" });
  });
export type ExperienceInput = z.infer<typeof ExperienceInput>;

/** The future dates a row may not have (a training or a job that hasn't happened yet). */
export function rowInFuture(r: { fromDate?: string | null; toDate?: string | null }, today: string): string | null {
  if (r.fromDate && r.fromDate > today) return "fromDate";
  if (r.toDate && r.toDate > today) return "toDate";
  return null;
}

/** A form's fields as strings (and the boxes as booleans), for these schemas. */
export function fields(f: FormData, names: readonly string[], boxes: readonly string[] = []): Record<string, string | boolean> {
  return { ...Object.fromEntries(names.map((k) => [k, String(f.get(k) ?? "")])), ...Object.fromEntries(boxes.map((k) => [k, f.get(k) === "on"])) };
}

/** zod issues → { field: code } */
export function issues(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

export type { BloodGroup, Gender, Religion };
