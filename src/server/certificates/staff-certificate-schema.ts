// A teacher's or staff member's certificate (T13.6): the experience certificate (অভিজ্ঞতা সনদ:
// from when to when, or till now) and the service certificate (চাকরির প্রত্যয়নপত্র: working here
// now — for a bank, a visa …). The record gives the rest; the office picks the kind, the last
// working day of someone who left, what it is for and a word on their work. No database here.
import { z } from "zod";
import { toEnglishDigits } from "@/lib/bangla";
import { isYmd } from "@/lib/dates";

export const STAFF_CERTIFICATE_KINDS = ["STAFF_EXPERIENCE", "STAFF_SERVICE"] as const;
export type StaffCertificateKind = (typeof STAFF_CERTIFICATE_KINDS)[number];

/** Offered in the conduct box (any text is allowed). */
export const STAFF_CONDUCTS = ["সন্তোষজনক", "অত্যন্ত সন্তোষজনক", "প্রশংসনীয়"] as const;

const tidy = (max: number, message: string) => z.string().default("").transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(max, { message }));

export const StaffCertificateInput = z.object({
  kind: z.enum(STAFF_CERTIFICATE_KINDS, { message: "kind" }),
  // the last working day (an experience certificate for someone who left); empty = still working
  until: z.string().default("").transform((s) => toEnglishDigits(s.trim())).refine((s) => s === "" || isYmd(s), { message: "until" }).transform((s) => s || null),
  purpose: tidy(100, "purpose"),
  conduct: tidy(60, "conduct"),
});
export type StaffCertificateInput = z.infer<typeof StaffCertificateInput>;

export const staffCertificateValues = (f: FormData) => ({
  kind: String(f.get("kind") ?? ""), until: String(f.get("until") ?? ""), purpose: String(f.get("purpose") ?? ""), conduct: String(f.get("conduct") ?? ""),
});
