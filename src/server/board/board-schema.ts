// The irregular candidate's form (add / edit), checked the same way in the browser and on the
// server. No database: the ids (section, subjects) are loaded through `sdb` by the service.
import { z } from "zod";
import { toEnglishDigits } from "@/lib/bangla";
import { parseAmount } from "@/lib/money";
import { CANDIDATE_KINDS, REG_SESSION, sitsAll } from "@/server/services/board";

const digits = (s: string) => toEnglishDigits(s).replace(/[\s-]/g, "");
const optionalDigits = (min: number, max: number, message: string) =>
  z.string().default("").transform(digits).refine((s) => s === "" || new RegExp(`^\\d{${min},${max}}$`).test(s), { message }).transform((s) => s || null);
const year = (message: string) =>
  z.string().default("").transform((s) => toEnglishDigits(s).trim()).refine((s) => s === "" || (/^\d{4}$/.test(s) && Number(s) >= 2015 && Number(s) <= 2100), { message }).transform((s) => (s ? Number(s) : null));

export const CandidateInput = z
  .object({
    kind: z.enum(CANDIDATE_KINDS, { message: "kind" }),
    examYear: year("examYear").refine((y) => y !== null, { message: "examYear" }).transform((y) => y!),
    prevYear: year("prevYear"),
    prevRoll: optionalDigits(4, 12, "prevRoll"),
    regNo: optionalDigits(6, 12, "regNo"),
    regSession: z.string().default("").transform((s) => toEnglishDigits(s).trim()).refine((s) => s === "" || REG_SESSION.test(s), { message: "regSession" }).transform((s) => s || null),
    prevGpa: z.string().default("").transform((s) => toEnglishDigits(s).trim()).refine((s) => s === "" || (/^[1-5](\.\d{1,2})?$/.test(s) && Number(s) <= 5), { message: "gpa" }).transform((s) => (s ? Number(s).toFixed(2) : null)),
    allSubjects: z.string().default("").transform((v) => v === "on"),
    // T8.8: on the old curriculum — the subjects are ticked one by one, whatever the kind
    oldList: z.string().default("").transform((v) => v === "on"),
    subjectIds: z.array(z.string()).default([]).transform((a) => [...new Set(a.map(Number).filter((n) => Number.isInteger(n) && n > 0))]),
    sectionId: z.coerce.number({ message: "section" }).int({ message: "section" }).positive({ message: "section" }),
    feeAmount: z.string().default("").transform((s) => parseAmount(toEnglishDigits(s).replace(/,/g, "").trim() || "0")).refine((s) => s !== null && s !== "", { message: "fee" }).transform((s) => s!),
    note: z.string().default("").transform((s) => s.trim().replace(/\s+/g, " ")).pipe(z.string().max(300, { message: "long" })).transform((s) => s || null),
  })
  .superRefine((c, ctx) => {
    if ((c.oldList || (c.kind === "FAILED" && !c.allSubjects)) && c.subjectIds.length === 0) ctx.addIssue({ code: "custom", message: "subjects", path: ["subjectIds"] });
    if ((c.kind === "FAILED" || c.kind === "IMPROVEMENT") && c.prevYear === null) ctx.addIssue({ code: "custom", message: "prevYear", path: ["prevYear"] });
    if (c.prevYear !== null && c.prevYear >= c.examYear) ctx.addIssue({ code: "custom", message: "prevYearAfter", path: ["prevYear"] });
  })
  // the kinds that sit everything do; a partial form's subjects are only kept when partial
  .transform((c) => {
    const all = !c.oldList && (sitsAll(c.kind) || c.allSubjects);
    return { ...c, allSubjects: all, subjectIds: all ? [] : c.subjectIds, prevGpa: c.kind === "IMPROVEMENT" ? c.prevGpa : null };
  });
export type CandidateInput = z.infer<typeof CandidateInput>;

export const CANDIDATE_FIELDS = ["kind", "examYear", "prevYear", "prevRoll", "regNo", "regSession", "prevGpa", "allSubjects", "oldList", "sectionId", "feeAmount", "note"] as const;

/** The form → checked input, or errors keyed by field name. */
export function parseCandidateForm(f: FormData): { ok: true; data: CandidateInput } | { ok: false; errors: Record<string, string> } {
  const raw: Record<string, unknown> = Object.fromEntries(CANDIDATE_FIELDS.map((k) => [k, String(f.get(k) ?? "")]));
  raw.subjectIds = f.getAll("subjectIds").map(String);
  const r = CandidateInput.safeParse(raw);
  if (r.success) return { ok: true, data: r.data };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) errors[i.path.map(String).join(".") || "form"] ??= i.message;
  return { ok: false, errors };
}

/** The board's result as the office types it: passed or not, and the GPA (a pass needs one). */
export function parseBoardResult(f: FormData): { ok: true; passed: boolean; gpa: string | null } | { ok: false; error: string } {
  const passed = String(f.get("passed") ?? "");
  if (passed !== "yes" && passed !== "no") return { ok: false, error: "passed" };
  const g = toEnglishDigits(String(f.get("gpa") ?? "")).trim();
  if (passed === "no") return { ok: true, passed: false, gpa: null };
  if (!/^[1-5](\.\d{1,2})?$/.test(g) || Number(g) > 5) return { ok: false, error: "gpa" };
  return { ok: true, passed: true, gpa: Number(g).toFixed(2) };
}
