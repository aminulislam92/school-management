// Rules for the discount form (US-6.3). No database access, so the browser form can import it.
import type { DiscountType } from "@prisma/client";
import { z } from "zod";
import { parseAmount } from "@/lib/money";

export const DISCOUNT_TYPES = ["PERCENT", "FIXED"] as const satisfies readonly DiscountType[];
export const DISCOUNT_FIELDS = ["studentCode", "feeTypeId", "type", "value", "reason"] as const;

export const DiscountInput = z
  .object({
    studentCode: z.string().trim().min(1, { message: "studentCode" }).max(20, { message: "studentCode" }),
    // "" = every fee type
    feeTypeId: z.string().transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n <= 0) ctx.addIssue({ code: "custom", message: "feeTypeId" });
      return n;
    }),
    type: z.enum(DISCOUNT_TYPES, { message: "type" }),
    value: z.string(),
    reason: z.string().trim().min(3, { message: "reason" }).max(200, { message: "reason" }),
  })
  .transform((d, ctx) => {
    const problem = valueProblem(d.type, d.value);
    if (problem) {
      ctx.addIssue({ code: "custom", path: ["value"], message: problem });
      return z.NEVER;
    }
    return { ...d, value: parseAmount(d.value)! };
  });
export type DiscountInput = z.infer<typeof DiscountInput>;

/** Percent: more than 0, at most 100 (100 = full free). Taka: more than 0. */
function valueProblem(type: string, raw: string): string | null {
  const value = parseAmount(raw);
  if (!value || Number(value) <= 0 || (type === "PERCENT" && Number(value) > 100)) return type === "PERCENT" ? "percent" : "amount";
  return null;
}

export type DiscountFormResult = { success: true; data: DiscountInput } | { success: false; errors: Record<string, string> };

/**
 * The form, with every problem at once. (zod skips the object-level amount check when another
 * field — say the reason — is already wrong, so the amount is checked here too.)
 */
export function parseDiscountForm(formData: FormData): DiscountFormResult {
  const raw = Object.fromEntries(DISCOUNT_FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  const r = DiscountInput.safeParse(raw);
  if (r.success) return { success: true, data: r.data };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) errors[String(i.path[0])] ??= i.message;
  if (!errors.value && !errors.type) {
    const problem = valueProblem(raw.type, raw.value);
    if (problem) errors.value = problem;
  }
  return { success: false, errors };
}
