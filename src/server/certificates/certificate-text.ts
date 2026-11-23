// A school's own certificate wording (T13.7), with no database (the settings form imports it).
// Each kind has one or two main sentences ("variants": a character certificate says "is" for a
// student studying now and "was" for a former one); each takes only its own {placeholders},
// filled in bold when printed. The number's first part (prefix) can be changed too: capital
// English letters, digits and "-" (it goes into the PDF's file name), never "/".
import { z } from "zod";
import type { CertificateKind } from "@prisma/client";
import { CERTIFICATE_KINDS } from "./certificate-schema";

const STUDENT = ["name", "father", "mother", "dob"] as const;
const PLACE = ["class", "section", "roll", "session"] as const;
const STAFF = ["name", "father", "mother", "designation", "type", "joined"] as const;

/** Per kind: each variant, the message it replaces (certificatePdf.<key>) and its placeholders. */
export const TEXT_VARIANTS: Record<CertificateKind, { variant: string; key: string; placeholders: readonly string[] }[]> = {
  TC: [{ variant: "text", key: "tc.text", placeholders: [...STUDENT, ...PLACE, "admitted", "left", "reason", "conduct"] }],
  TESTIMONIAL: [{ variant: "text", key: "testimonial.text", placeholders: [...STUDENT, "exam", "year", "board", "group", "gpa", "roll", "reg", "session", "conduct"] }],
  STUDYING: [{ variant: "text", key: "studying.text", placeholders: [...STUDENT, ...PLACE, "code", "admitted", "conduct"] }],
  CHARACTER: [
    { variant: "textNow", key: "character.textNow", placeholders: [...STUDENT, ...PLACE, "code", "admitted", "conduct"] },
    { variant: "textBefore", key: "character.textBefore", placeholders: [...STUDENT, ...PLACE, "code", "admitted", "conduct"] },
  ],
  STAFF_EXPERIENCE: [
    { variant: "textNow", key: "staffExperience.textNow", placeholders: [...STAFF, "length"] },
    { variant: "textBefore", key: "staffExperience.textBefore", placeholders: [...STAFF, "until", "length"] },
  ],
  STAFF_SERVICE: [{ variant: "text", key: "staffService.text", placeholders: STAFF }],
};

export const TEXT_MAX = 1500;
export const PREFIX_RE = /^[A-Z][A-Z0-9-]{0,9}$/;

/** What the certificate keeps: per variant, the school's sentence in each language (when set). */
export type CustomTexts = Record<string, { bn?: string; en?: string }>;

/**
 * Why a sentence can't be used, or null: "short" (under 20 characters), "long", "braces" (a "{"
 * or "}" that isn't a whole placeholder), "unknown" (a placeholder this variant doesn't have),
 * "noName" (it must say whose certificate it is).
 */
export function textProblem(text: string, placeholders: readonly string[]): { error: "short" | "long" | "braces" | "noName" } | { error: "unknown"; name: string } | null {
  if (text.length < 20) return { error: "short" };
  if (text.length > TEXT_MAX) return { error: "long" };
  const names = [...text.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]);
  if (/[{}]/.test(text.replace(/\{[a-z]+\}/g, ""))) return { error: "braces" };
  const unknown = names.find((n) => !placeholders.includes(n));
  if (unknown) return { error: "unknown", name: unknown };
  if (!names.includes("name")) return { error: "noName" };
  return null;
}

/** The sentence with its placeholders filled: `wrap` marks each value (bold when printed). */
export function fillText(text: string, values: Record<string, string>, wrap: (v: string) => string = (v) => v): string {
  return text.replace(/\{([a-z]+)\}/g, (all, n: string) => (n in values ? wrap(values[n]) : all));
}

const tidy = (s: unknown) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, " ").trim();

/** The form for one kind: the prefix (empty = the default), and per variant a bn and an en sentence (empty = the default). */
export function certificateKindInput(kind: CertificateKind) {
  const variants = TEXT_VARIANTS[kind];
  return z
    .object({
      prefix: z.string().default("").transform((s) => s.trim().toUpperCase()).refine((s) => s === "" || PREFIX_RE.test(s), { message: "prefix" }),
      texts: z.record(z.string(), z.object({ bn: z.string().default(""), en: z.string().default("") })),
    })
    .superRefine((v, ctx) => {
      for (const { variant, placeholders } of variants) {
        for (const lang of ["bn", "en"] as const) {
          const text = tidy(v.texts[variant]?.[lang]);
          const p = text ? textProblem(text, placeholders) : null;
          // "unknown:<name>" so the form can say which placeholder
          if (p) ctx.addIssue({ code: "custom", path: [`${variant}.${lang}`], message: "name" in p ? `unknown:${p.name}` : p.error });
        }
      }
    })
    .transform((v) => {
      const texts: CustomTexts = {};
      for (const { variant } of variants) {
        const bn = tidy(v.texts[variant]?.bn);
        const en = tidy(v.texts[variant]?.en);
        if (bn || en) texts[variant] = { ...(bn ? { bn } : {}), ...(en ? { en } : {}) };
      }
      return { prefix: v.prefix || null, texts };
    });
}
export type CertificateKindInput = z.infer<ReturnType<typeof certificateKindInput>>;

/** The form's values: prefix, and "<variant>.bn" / "<variant>.en". */
export function certificateKindValues(kind: CertificateKind, f: FormData) {
  const values: Record<string, string> = { prefix: String(f.get("prefix") ?? "") };
  for (const { variant } of TEXT_VARIANTS[kind]) for (const lang of ["bn", "en"]) values[`${variant}.${lang}`] = String(f.get(`${variant}.${lang}`) ?? "");
  return values;
}
export const kindInputFromValues = (kind: CertificateKind, values: Record<string, string>) => ({
  prefix: values.prefix,
  texts: Object.fromEntries(TEXT_VARIANTS[kind].map(({ variant }) => [variant, { bn: values[`${variant}.bn`], en: values[`${variant}.en`] }])),
});

/** The letterhead: a line under the name and who signs, both languages, all optional. */
const line = (max: number) => z.string().default("").transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(max, { message: `max${max}` })).transform((s) => s || null);
export const LetterheadInput = z.object({ noteBn: line(150), noteEn: line(150), signerBn: line(60), signerEn: line(60) });
export type LetterheadInput = z.infer<typeof LetterheadInput>;
export const letterheadValues = (f: FormData) => ({
  noteBn: String(f.get("noteBn") ?? ""), noteEn: String(f.get("noteEn") ?? ""), signerBn: String(f.get("signerBn") ?? ""), signerEn: String(f.get("signerEn") ?? ""),
});

export { CERTIFICATE_KINDS };
