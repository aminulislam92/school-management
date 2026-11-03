// Rules for the late-fee rule form (US-6.5). No database access, so the browser form can import it.
import type { LateFeeType } from "@prisma/client";
import { parseAmount } from "@/lib/money";

export const LATE_FEE_TYPES = ["FIXED_ONCE", "PER_DAY", "PER_MONTH"] as const satisfies readonly LateFeeType[];
export const LATE_FEE_FIELDS = ["isActive", "dueDay", "type", "amount", "maxAmount"] as const;

export type LateFeeInput = { isActive: boolean; dueDay: number; type: LateFeeType; amount: string; maxAmount: string | null };
export type LateFeeFormResult = { success: true; data: LateFeeInput } | { success: false; errors: Record<string, string> };

/** Every problem at once. Day 1–28, so the due date exists in every month (also February). */
export function parseLateFeeForm(formData: FormData): LateFeeFormResult {
  const raw = Object.fromEntries(LATE_FEE_FIELDS.map((k) => [k, String(formData.get(k) ?? "").trim()]));
  const errors: Record<string, string> = {};
  const day = Number(raw.dueDay.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
  if (!Number.isInteger(day) || day < 1 || day > 28) errors.dueDay = "dueDay";
  const type = (LATE_FEE_TYPES as readonly string[]).includes(raw.type) ? (raw.type as LateFeeType) : null;
  if (!type) errors.type = "type";
  const amount = parseAmount(raw.amount);
  if (!amount || Number(amount) <= 0) errors.amount = "amount";
  const max = parseAmount(raw.maxAmount);
  if (max === null || (max !== "" && Number(max) <= 0)) errors.maxAmount = "maxAmount";
  else if (max && amount && type !== "FIXED_ONCE" && Number(max) < Number(amount)) errors.maxAmount = "maxBelowAmount";
  if (Object.keys(errors).length) return { success: false, errors };
  return {
    success: true,
    // A cap means nothing for a one-off amount: don't keep one.
    data: { isActive: raw.isActive === "on", dueDay: day, type: type!, amount: amount!, maxAmount: type === "FIXED_ONCE" || !max ? null : max },
  };
}
