// Rules for the class-subject form. No database access, so the browser form can import it.
import type { MarksMode, SubjectType } from "@prisma/client";
import { z } from "zod";
import { isMarksMode, normalRules } from "@/server/services/exam-rules";

export const SUBJECT_TYPES = ["COMPULSORY", "OPTIONAL", "RELIGION"] as const satisfies readonly SubjectType[];

const intOrNull = (message: string) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 200), { message });
const full = (message: string) => intOrNull(message).transform((v) => v ?? 0);

export const ClassSubjectInput = z.object({
  classId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number({ message: "subject" }).int().positive({ message: "subject" }),
  groupId: z
    .string()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v > 0), { message: "group" }),
  type: z.enum(SUBJECT_TYPES, { message: "type" }),
  writtenFull: full("marks"),
  writtenPass: intOrNull("marks"), // empty → 33%
  mcqFull: full("marks"),
  mcqPass: intOrNull("marks"),
  practicalFull: full("marks"),
  practicalPass: intOrNull("marks"),
  sortOrder: intOrNull("sortOrder"),
  // an elective that can only be the 4th subject (Agriculture, Home Science); ignored for other types
  fourthOnly: z.union([z.boolean(), z.string()]).optional().transform((v) => v === true || v === "on" || v === "true"),
  // a 4th-only subject: the elective that must then be a main subject (Agriculture → Biology); empty = none
  fourthNeedsId: z
    .string()
    .optional()
    .transform((v) => (!v ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v > 0), { message: "fourthNeeds" }),
  // COMPULSORY only (T4.21): off = taught and marked, but outside GPA, pass/fail, total and merit.
  // Missing (an import, an older caller) = counts; the form sends "" when unticked.
  countsInResult: z.union([z.boolean(), z.string()]).optional().transform((v) => v === undefined || v === true || v === "on" || v === "true"),
  // T9.1 (COMPULSORY only): marks needed / optional / none; in the exam routine and admit card.
  // Missing (an import) = REQUIRED and in the routine; the form sends "" when unticked.
  marksMode: z.string().optional().transform((v): MarksMode => (isMarksMode(v) ? v : "REQUIRED")),
  inRoutine: z.union([z.boolean(), z.string()]).optional().transform((v) => v === undefined || v === true || v === "on" || v === "true"),
});
export type ClassSubjectInput = z.infer<typeof ClassSubjectInput>;

export const CLASS_SUBJECT_FIELDS = [
  "classId", "subjectId", "groupId", "type",
  "writtenFull", "writtenPass", "mcqFull", "mcqPass", "practicalFull", "practicalPass", "sortOrder", "fourthOnly", "fourthNeedsId", "countsInResult", "marksMode", "inRoutine",
] as const;

/** The three switches as stored (T9.1). */
export const rulesFor = (input: { type: SubjectType; countsInResult: boolean; marksMode: MarksMode; inRoutine: boolean }) =>
  normalRules(input.type, { marksMode: input.marksMode, countsInResult: input.countsInResult, inRoutine: input.inRoutine });

export function parseClassSubjectForm(formData: FormData) {
  return ClassSubjectInput.safeParse(Object.fromEntries(CLASS_SUBJECT_FIELDS.map((k) => [k, String(formData.get(k) ?? "")])));
}
