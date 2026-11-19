// Rules for the subject form. No database access, so the browser form can import it.
//   SINGLE    — one subject, e.g. "গণিত / Mathematics", code 109 (religion subjects say which religion)
//   TWO_PAPER — e.g. "বাংলা / Bangla" with codes 101 + 102: one combined parent (for the
//               result, US-7.3: both papers' marks are added) and its 1st and 2nd paper.
// Every subject has a stage (which classes it is for). A code is unique within its stage, as on
// the boards' lists: SSC 109 = Mathematics, HSC 109 = Economics. ALL = every class.
import type { Religion } from "@prisma/client";
import { z } from "zod";

export const RELIGIONS = ["ISLAM", "HINDU", "BUDDHIST", "CHRISTIAN", "OTHER"] as const satisfies readonly Religion[];
export const SUBJECT_KINDS = ["SINGLE", "TWO_PAPER"] as const;
export const SUBJECT_STAGES = ["ALL", "PRE_PRIMARY", "PRIMARY", "SECONDARY", "HIGHER_SECONDARY"] as const;
export type SubjectStage = (typeof SUBJECT_STAGES)[number];
type ClassLevel = Exclude<SubjectStage, "ALL">;

/** Two subjects may share a code only in different stages; ALL takes the code everywhere. */
export const stagesOverlap = (a: SubjectStage, b: SubjectStage) => a === "ALL" || b === "ALL" || a === b;

/** Can a class of this level take a subject of this stage? */
export const fitsLevel = (stage: SubjectStage, level: ClassLevel) => stage === "ALL" || stage === level;

/** The stages whose codes clash with `stage` (to look them up in the database). */
export const clashingStages = (stage: SubjectStage): SubjectStage[] => (stage === "ALL" ? [...SUBJECT_STAGES] : ["ALL", stage]);

/**
 * The subject a code means in a class of this level: the one of the class's own stage, else
 * the one for ALL. `null` when the code isn't known at all; "wrongStage" when it is, but only
 * for other stages (e.g. an HSC code typed for Class Nine).
 */
export function pickByCode<S extends { code: string; stage: SubjectStage }>(subjects: readonly S[], code: string, level: ClassLevel): S | null | "wrongStage" {
  const same = subjects.filter((s) => s.code.toUpperCase() === code.toUpperCase());
  if (same.length === 0) return null;
  return same.find((s) => s.stage === level) ?? same.find((s) => s.stage === "ALL") ?? "wrongStage";
}

const name = z.string().trim().min(1, { message: "name" }).max(60, { message: "name" });
const code = z.string().trim().toUpperCase().regex(/^[0-9A-Z-]{1,10}$/, { message: "code" });
const religion = z.string().transform((v) => (v === "" ? null : v)).pipe(z.enum(RELIGIONS, { message: "religion" }).nullable());
const stage = z
  .string()
  .optional()
  .transform((v) => (v ? v : "ALL"))
  .pipe(z.enum(SUBJECT_STAGES, { message: "stage" }));

export const NewSubjectInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("SINGLE"), nameBn: name, nameEn: name, code, religion, stage }),
  z
    .object({ kind: z.literal("TWO_PAPER"), nameBn: name, nameEn: name, code1: code, code2: code, stage })
    .refine((v) => v.code1 !== v.code2, { message: "sameCodes", path: ["code2"] }),
]);
export type NewSubjectInput = z.infer<typeof NewSubjectInput>;

/** Editing one subject (a single one, a paper, or a combined parent's name). */
export const EditSubjectInput = z.object({ nameBn: name, nameEn: name, code: code.optional(), religion: religion.optional(), stage: z.enum(SUBJECT_STAGES, { message: "stage" }).optional() });
export type EditSubjectInput = z.infer<typeof EditSubjectInput>;

export const SUBJECT_FIELDS = ["kind", "nameBn", "nameEn", "code", "code1", "code2", "religion", "stage"] as const;

const get = (formData: FormData, k: string) => String(formData.get(k) ?? "");

export function parseNewSubjectForm(formData: FormData) {
  return NewSubjectInput.safeParse(Object.fromEntries(SUBJECT_FIELDS.map((k) => [k, get(formData, k)])));
}

export function parseEditSubjectForm(formData: FormData) {
  return EditSubjectInput.safeParse({
    nameBn: get(formData, "nameBn"),
    nameEn: get(formData, "nameEn"),
    code: formData.has("code") ? get(formData, "code") : undefined,
    religion: formData.has("religion") ? get(formData, "religion") : undefined,
    stage: formData.has("stage") ? get(formData, "stage") : undefined,
  });
}

/** Names of the two papers: "বাংলা" → "বাংলা প্রথম পত্র", "Bangla" → "Bangla 1st Paper". */
export const paperNames = (nameBn: string, nameEn: string) => [
  { nameBn: `${nameBn} প্রথম পত্র`, nameEn: `${nameEn} 1st Paper` },
  { nameBn: `${nameBn} দ্বিতীয় পত্র`, nameEn: `${nameEn} 2nd Paper` },
];

/** The combined parent's code follows its papers: "101+102". */
export const combinedCode = (codes: string[]) => codes.join("+");
