// Staff forms (US-4.1, 1.4). No database here, so client forms may import it.
import { z } from "zod";
import { isYmd } from "@/lib/dates";
import { STAFF_ROLES } from "@/server/auth/permissions";
import { bdPhone, digitsOnly } from "@/server/students/admission-schema";

export { STAFF_ROLES };
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Offered in the designation box (any text is allowed). */
export const DESIGNATIONS = ["headTeacher", "assistantHead", "seniorTeacher", "assistantTeacher", "lecturer", "officeAssistant", "accountant", "librarian", "lab", "guard"] as const;

/** Office, accounts, library, lab, guard … work reads as STAFF (কর্মচারী), the rest as TEACHER; the school can change it (website settings). */
const STAFF_WORK = /office|account|librar|lab|guard|peon|cleaner|clerk|driver|night|অফিস|হিসাব|গ্রন্থাগার|লাইব্রেরি|ল্যাব|প্রহরী|দারোয়ান|দপ্তরী|পিয়ন|পরিচ্ছন্ন|আয়া|ঝাড়ু|চালক|কেরানি|করণিক/i;
/**
 * T2.18: য়, ড়, ঢ় can be typed as one letter (U+09DF, U+09DC, U+09DD) or as য/ড/ঢ + the dot (়);
 * keyboards differ. NFC turns both into the second (the one letters are excluded from composing), the
 * form the words above are written in — so a typed "আয়া" is found either way.
 */
export const sameBangla = (s: string) => s.normalize("NFC");
export const categoryFor = (designation: string): "TEACHER" | "STAFF" => (STAFF_WORK.test(sameBangla(designation)) ? "STAFF" : "TEACHER");

const BANGLA = /[ঀ-৿]/;
const optional = (max: number, message: string) =>
  z.string().trim().max(max, { message }).transform((s) => s || null);

export const StaffInput = z.object({
  nameBn: z
    .string()
    .trim()
    .max(100, { message: "nameBn" })
    .refine((s) => !s || BANGLA.test(s), { message: "nameBn" })
    .transform((s) => s || null),
  nameEn: z.string().trim().min(2, { message: "nameEn" }).max(100, { message: "nameEn" }).regex(/^[A-Za-z][A-Za-z .'()-]*$/, { message: "nameEn" }),
  designation: z.string().trim().min(2, { message: "designation" }).max(80, { message: "designation" }),
  phone: bdPhone,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(120, { message: "email" })
    .refine((s) => !s || z.email().safeParse(s).success, { message: "email" })
    .transform((s) => s || null),
  joiningDate: z
    .string()
    .trim()
    .refine((s) => !s || isYmd(s), { message: "joiningDate" })
    .transform((s) => s || null),
  qualification: optional(150, "qualification"),
  // MPO index number: digits only (Bangla digits are fine to type).
  indexNo: z
    .string()
    .transform(digitsOnly)
    .refine((s) => s === "" || /^\d{4,12}$/.test(s), { message: "indexNo" })
    .transform((s) => s || null),
  // pay grade, e.g. "১০" or "10" (the leave register shows it); the CSV import leaves it out
  grade: z.string().trim().max(20, { message: "grade" }).optional().transform((s) => s || null),
});
export type StaffInput = z.infer<typeof StaffInput>;

export const STAFF_FIELDS = ["nameBn", "nameEn", "designation", "phone", "email", "joiningDate", "qualification", "indexNo", "grade"] as const;
export const staffFormValues = (f: FormData) => Object.fromEntries(STAFF_FIELDS.map((k) => [k, String(f.get(k) ?? "")]));

/** zod issues → { phone: "phone", nameEn: "nameEn" } */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}

/** The roles ticked in a form; anything that isn't a staff role is dropped. */
export function rolesFromForm(f: FormData): StaffRole[] {
  const ticked = new Set(f.getAll("roles").map(String));
  return STAFF_ROLES.filter((r) => ticked.has(r));
}

/** A login may use the e-mail or the phone number (or both) as the name to log in with. */
export const LoginInput = z.object({
  roles: z.array(z.enum(STAFF_ROLES)).min(1, { message: "noRole" }),
});
