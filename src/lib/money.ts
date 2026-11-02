// Money as text, never as a JS number: "1500", "1,500", "১৫০০.৫" → "1500.50".
// The database keeps Decimal(10,2); these helpers only check and normalise what people type,
// so 0.1 + 0.2 problems never happen. No database or server-only code here: forms can use it too.
import { toEnglishDigits } from "./bangla";

/** Largest amount a Decimal(10,2) column holds. */
export const MAX_AMOUNT = "99999999.99";

/**
 * Typed text → "1500.00", or null when it isn't a valid amount (negative, letters, more than
 * two decimals, too big). Empty text → "" (meaning "no amount").
 */
export function parseAmount(raw: string): string | null {
  const s = toEnglishDigits(raw).replace(/[,\s৳]/g, "").trim();
  if (s === "") return "";
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const whole = m[1].replace(/^0+(?=\d)/, "");
  return `${whole}.${(m[2] ?? "").padEnd(2, "0")}`;
}

/** A Decimal / number / string from the database → "1500.00" (for comparing and logging). */
export function amountText(v: { toFixed(n: number): string } | string): string {
  return typeof v === "string" ? (parseAmount(v) ?? v) : v.toFixed(2);
}
