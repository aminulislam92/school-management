// Rules for the result config form (US-7.4). No database access, so the browser form can import it.
import type { ResultMethod } from "@prisma/client";
import { toEnglishDigits } from "@/lib/bangla";
import { checkWeights, type ExamWeight } from "@/server/services/weighted-result";

export const RESULT_METHODS = ["FINAL_ONLY", "WEIGHTED"] as const satisfies readonly ResultMethod[];
export type ConfigInput = { method: ResultMethod; finalExamId: number | null; gradeScaleId: number; weights: ExamWeight[] };

/** Fields: method, finalExamId, gradeScaleId, weight:<examId> (empty = exam not used). */
export function parseConfigForm(f: Record<string, string>): { ok: true; data: ConfigInput } | { ok: false; errors: Record<string, string>; total?: number } {
  const errors: Record<string, string> = {};
  const method = f.method as ResultMethod;
  if (!(RESULT_METHODS as readonly string[]).includes(method)) errors.method = "method";
  const gradeScaleId = Number(f.gradeScaleId);
  if (!Number.isInteger(gradeScaleId) || gradeScaleId <= 0) errors.gradeScaleId = "scale";
  let finalExamId: number | null = null;
  const weights: ExamWeight[] = [];
  let total: number | undefined;
  if (method === "FINAL_ONLY") {
    finalExamId = Number(f.finalExamId);
    if (!Number.isInteger(finalExamId) || finalExamId <= 0) errors.finalExamId = "finalExam";
  } else if (method === "WEIGHTED") {
    for (const [k, v] of Object.entries(f)) {
      const m = /^weight:(\d+)$/.exec(k);
      const t = toEnglishDigits(v ?? "").trim();
      if (!m || t === "") continue;
      if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) {
        errors.weights = "weightNumber";
        continue;
      }
      if (Number(t) > 0) weights.push({ examId: Number(m[1]), weight: Number(t) });
    }
    if (!errors.weights) {
      const c = checkWeights(weights);
      if (!c.ok) {
        errors.weights = c.error;
        total = c.total;
      }
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors, total };
  return { ok: true, data: { method, finalExamId, gradeScaleId, weights } };
}
