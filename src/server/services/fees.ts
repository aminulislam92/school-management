// Invoice rules (US-6.4). Pure functions: no database, so every rule has a unit test.
//
//   - money is text "1500.00" in and out; inside, whole paisa (integers), never JS floats
//   - the amount: the class's amount for the fee type; a group's own amount wins over "all groups"
//   - the discount: one for this fee type wins over one for "all fees"; percent is rounded to
//     the paisa (half up); a fixed discount never goes above the fee — the total is never negative
//   - monthly fees: every month of the session from the month the student joined (mid-year
//     admission) up to the month asked for; never twice for the same month
//   - one-time fees: once per enrollment; exam fees: once per exam
import type { DiscountType, FeeFrequency } from "@prisma/client";

export type Money = string; // "1500.00"

// ── Money in paisa ───────────────────────────────────────────────────────

/** "1500.50" → 150050. Only for already-checked amounts (src/lib/money.ts parseAmount). */
export function toPaisa(m: Money): number {
  const neg = m.startsWith("-");
  const [whole, frac = ""] = (neg ? m.slice(1) : m).split(".");
  const p = Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
  return neg ? -p : p;
}

/** 150050 → "1500.50", -5000 → "-50.00". */
export function fromPaisa(p: number): Money {
  const neg = p < 0;
  const a = Math.abs(p);
  return `${neg ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}

// ── Amount and discount ─────────────────────────────────────────────────

export type FeeAmount = { classId: number; groupId: number | null; feeTypeId: number; amount: Money };

/** The class's amount for a fee type; a group's own amount wins over the "all groups" one. Null = no such fee. */
export function feeAmountFor(amounts: readonly FeeAmount[], who: { classId: number; groupId: number | null }, feeTypeId: number): Money | null {
  const mine = amounts.filter((a) => a.classId === who.classId && a.feeTypeId === feeTypeId);
  const own = who.groupId !== null ? mine.find((a) => a.groupId === who.groupId) : undefined;
  return (own ?? mine.find((a) => a.groupId === null))?.amount ?? null;
}

export type Discount = { id: number; feeTypeId: number | null; type: DiscountType; value: Money; reason: string };

/** Which active discount applies to a fee type: one for this fee wins over one for "all fees". */
export function pickDiscount(discounts: readonly Discount[], feeTypeId: number): Discount | null {
  return discounts.find((d) => d.feeTypeId === feeTypeId) ?? discounts.find((d) => d.feeTypeId === null) ?? null;
}

/** How much the discount takes off this fee (never more than the fee). */
export function discountOff(fee: Money, d: Discount): Money {
  const feeP = toPaisa(fee);
  if (d.type === "FIXED") return fromPaisa(Math.min(toPaisa(d.value), feeP));
  // value "12.50" % → 1250 hundredths of a percent; off = fee × 1250 / 10000, rounded half up.
  const off = Math.floor((feeP * toPaisa(d.value) + 5000) / 10000);
  return fromPaisa(Math.min(off, feeP));
}

export type PlannedLine = { type: "FEE" | "DISCOUNT"; description: string; amount: Money };

/** The lines of one invoice: the fee, and the discount as a negative line (if any), with the total. */
export function invoiceLines(fee: Money, feeLabel: string, discount: Discount | null): { lines: PlannedLine[]; total: Money; discountId: number | null } {
  const lines: PlannedLine[] = [{ type: "FEE", description: feeLabel, amount: fee }];
  let total = toPaisa(fee);
  if (discount) {
    const off = toPaisa(discountOff(fee, discount));
    if (off > 0) {
      const what = discount.type === "PERCENT" ? `${Number(discount.value)}%` : `৳${Number(discount.value)}`;
      lines.push({ type: "DISCOUNT", description: `ছাড় ${what}: ${discount.reason}`, amount: fromPaisa(-off) });
      total -= off;
    }
  }
  return { lines, total: fromPaisa(total), discountId: discount?.id ?? null };
}

// ── Periods ──────────────────────────────────────────────────────────────

const ymOf = (ymd: string) => ymd.slice(0, 7);
function nextYm(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * The months a monthly fee is billed for: from the later of the session start and the day the
 * student joined, to the earlier of the session end and `upTo` ("YYYY-MM"), both included.
 * January–December for a school session; the college session's own months (US-6.4).
 */
export function billableMonths(session: { start: string; end: string }, joinedOn: string, upTo: string): string[] {
  const from = ymOf(joinedOn > session.start ? joinedOn : session.start);
  const to = upTo < ymOf(session.end) ? upTo : ymOf(session.end);
  const out: string[] = [];
  for (let m = from; m <= to; m = nextYm(m)) out.push(m);
  return out;
}

/** Due date of a month's fee: that month's `dueDay` (default the 10th), kept inside the month. */
export function monthDueDate(ym: string, dueDay = 10): string {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${String(Math.min(Math.max(dueDay, 1), last)).padStart(2, "0")}`;
}

const BN_MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const toBn = (s: string) => s.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** "মাসিক বেতন - জানুয়ারি ২০২৬" (monthly), "ভর্তি ফি - ২০২৬" (one-time), "পরীক্ষা ফি - অর্ধবার্ষিক" (exam). */
export function invoiceTitle(feeNameBn: string, period: { ym?: string; session?: string; exam?: string }): string {
  if (period.ym) {
    const [y, m] = period.ym.split("-");
    return `${feeNameBn} - ${BN_MONTHS[Number(m) - 1]} ${toBn(y)}`;
  }
  return `${feeNameBn} - ${period.exam ?? toBn(period.session ?? "")}`;
}

// ── Planning a batch ─────────────────────────────────────────────────────

export type BillEnrollment = { enrollmentId: number; classId: number; groupId: number | null; joinedOn: string; discounts: Discount[] };
export type BillFeeType = { id: number; nameBn: string; frequency: FeeFrequency };
/** What to bill: a monthly fee up to a month; a one-time fee; an exam fee for one exam. */
export type BillPeriod = { kind: "MONTHLY"; upTo: string; dueDay?: number } | { kind: "ONE_TIME"; dueDate: string } | { kind: "EXAM"; examId: number; examName: string; dueDate: string };

export type PlannedInvoice = {
  enrollmentId: number;
  feeTypeId: number;
  periodYear: number | null;
  periodMonth: number | null;
  examId: number | null;
  title: string;
  dueDate: string;
  total: Money;
  lines: PlannedLine[];
  discountId: number | null;
};
export type Skipped = { enrollmentId: number; reason: "noAmount" | "frequency" };

/** The key that makes an invoice unique: a month, the whole enrollment (one-time) or an exam. */
export const invoiceKey = (i: { enrollmentId: number; feeTypeId: number; periodYear: number | null; periodMonth: number | null; examId: number | null }) =>
  `${i.enrollmentId}:${i.feeTypeId}:${i.periodYear ?? "-"}:${i.periodMonth ?? "-"}:${i.examId ?? "-"}`;

/**
 * Plan the invoices for some enrollments and one fee type. `existing` holds the keys of
 * invoices already made (any status), so running this twice never bills twice.
 */
export function planInvoices(input: {
  session: { name: string; start: string; end: string };
  feeType: BillFeeType;
  period: BillPeriod;
  enrollments: readonly BillEnrollment[];
  amounts: readonly FeeAmount[];
  existing: ReadonlySet<string>;
}): { invoices: PlannedInvoice[]; skipped: Skipped[]; already: number } {
  const { session, feeType, period, amounts, existing } = input;
  const invoices: PlannedInvoice[] = [];
  const skipped: Skipped[] = [];
  let already = 0;
  if (period.kind !== feeType.frequency) {
    return { invoices, skipped: input.enrollments.map((e) => ({ enrollmentId: e.enrollmentId, reason: "frequency" })), already };
  }

  for (const e of input.enrollments) {
    const fee = feeAmountFor(amounts, e, feeType.id);
    if (fee === null) {
      skipped.push({ enrollmentId: e.enrollmentId, reason: "noAmount" });
      continue;
    }
    const discount = pickDiscount(e.discounts, feeType.id);
    const periods =
      period.kind === "MONTHLY"
        ? billableMonths(session, e.joinedOn, period.upTo).map((ym) => ({ ym, year: Number(ym.slice(0, 4)), month: Number(ym.slice(5)), examId: null, due: monthDueDate(ym, period.dueDay) }))
        : [{ ym: undefined, year: null, month: null, examId: period.kind === "EXAM" ? period.examId : null, due: period.dueDate }];

    for (const p of periods) {
      const base = { enrollmentId: e.enrollmentId, feeTypeId: feeType.id, periodYear: p.year, periodMonth: p.month, examId: p.examId };
      if (existing.has(invoiceKey(base))) {
        already++;
        continue;
      }
      const title = invoiceTitle(feeType.nameBn, { ym: p.ym, session: session.name, exam: period.kind === "EXAM" ? period.examName : undefined });
      invoices.push({ ...base, title, dueDate: p.due, ...invoiceLines(fee, title, discount) });
    }
  }
  return { invoices, skipped, already };
}
