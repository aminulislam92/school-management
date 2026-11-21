// The testimonial (প্রশংসাপত্র, T13.4) form: the board exam a student passed and their result,
// typed by the office (a regular candidate's roll and registration aren't in the system; an
// irregular one's start from the board list). No database, so the form may import it.
import { z } from "zod";
import { toEnglishDigits } from "@/lib/bangla";
import { EDUCATION_BOARDS } from "@/server/school-defaults";

export const TESTIMONIAL_EXAMS = ["SSC", "HSC", "DAKHIL", "ALIM"] as const;
export type TestimonialExam = (typeof TESTIMONIAL_EXAMS)[number];
export { EDUCATION_BOARDS };

const digits = (min: number, max: number, message: string) =>
  z.string().transform((s) => toEnglishDigits(s).replace(/\s+/g, "")).refine((s) => new RegExp(`^\\d{${min},${max}}$`).test(s), { message });

export const testimonialInput = (thisYear: number) =>
  z.object({
    exam: z.enum(TESTIMONIAL_EXAMS, { message: "exam" }),
    year: z.string().transform((s) => Number(toEnglishDigits(s.trim()))).refine((n) => Number.isInteger(n) && n >= 1980 && n <= thisYear, { message: "year" }),
    board: z.enum(EDUCATION_BOARDS, { message: "board" }),
    roll: digits(4, 10, "roll"),
    regNo: digits(4, 12, "regNo"),
    // "2022-23" or "2022-2023"
    session: z.string().transform((s) => toEnglishDigits(s).replace(/\s+/g, "").replace(/[–—]/g, "-")).refine((s) => /^\d{4}-(\d{2}|\d{4})$/.test(s), { message: "session" }),
    group: z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().min(2, { message: "group" }).max(40, { message: "group" })),
    // 1.00 – 5.00, two places
    gpa: z.string().transform((s) => toEnglishDigits(s.trim())).refine((s) => /^\d(\.\d{1,2})?$/.test(s) && Number(s) >= 1 && Number(s) <= 5, { message: "gpa" }).transform((s) => Number(s).toFixed(2)),
    conduct: z.string().default("").transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(60, { message: "conduct" })),
  });
export type TestimonialInput = z.infer<ReturnType<typeof testimonialInput>>;

export const TESTIMONIAL_FIELDS = ["exam", "year", "board", "roll", "regNo", "session", "group", "gpa", "conduct"] as const;
export const testimonialValues = (f: FormData) => Object.fromEntries(TESTIMONIAL_FIELDS.map((k) => [k, String(f.get(k) ?? "")]));
