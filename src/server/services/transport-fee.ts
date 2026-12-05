// The transport fee (T17.3). Pure: no database, so every rule has a unit test.
//   - the fee a month: the stop's own (by distance), else the route's; none set → not billed (counted)
//   - months: from the month the ride started to the month it ended (a ride ended in March is
//     billed for March, not April — "stops from the next month"), inside the session, up to the
//     month asked for; one invoice a month per student (a student who changed route in a month
//     pays that month once, at the ride that started first)
//   - the student's discount for this fee (or for all fees) as on every other fee
import { type Discount, fromPaisa, invoiceKey, invoiceLines, invoiceTitle, monthDueDate, type Money, type PlannedInvoice, pickDiscount, toPaisa } from "./fees";

export const TRANSPORT_FEE_TYPE = { nameBn: "যাতায়াত ফি", nameEn: "Transport Fee" } as const;

export type Ride = {
  assignmentId: number;
  enrollmentId: number;
  startedOn: string; // YYYY-MM-DD
  endedOn: string | null;
  routeFee: Money | null;
  stopFee: Money | null;
  route: string;
  stop: string;
};

/** The fee a month for a ride: the stop's wins over the route's; null when neither is set. */
export const rideFee = (r: Pick<Ride, "routeFee" | "stopFee">): Money | null => r.stopFee ?? r.routeFee;

const nextYm = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/** The months a ride is billed for (YYYY-MM), inside the session and up to `upTo`. */
export function rideMonths(r: Pick<Ride, "startedOn" | "endedOn">, session: { start: string; end: string }, upTo: string): string[] {
  const from = (r.startedOn > session.start ? r.startedOn : session.start).slice(0, 7);
  let to = session.end.slice(0, 7);
  if (r.endedOn && r.endedOn.slice(0, 7) < to) to = r.endedOn.slice(0, 7);
  if (upTo < to) to = upTo;
  const out: string[] = [];
  for (let m = from; m <= to; m = nextYm(m)) out.push(m);
  return out;
}

export function planTransportInvoices(input: {
  session: { start: string; end: string };
  feeType: { id: number; nameBn: string };
  upTo: string; // YYYY-MM
  dueDay?: number;
  rides: readonly Ride[];
  discounts: ReadonlyMap<number, readonly Discount[]>;
  existing: ReadonlySet<string>;
}): { invoices: PlannedInvoice[]; noFee: number; already: number } {
  const invoices: PlannedInvoice[] = [];
  const taken = new Set(input.existing);
  let noFee = 0;
  let already = 0;
  const rides = [...input.rides].sort((a, b) => a.startedOn.localeCompare(b.startedOn) || a.assignmentId - b.assignmentId);
  for (const r of rides) {
    const fee = rideFee(r);
    if (fee === null || toPaisa(fee) <= 0) {
      if (fee === null) noFee++;
      continue;
    }
    const discount = pickDiscount(input.discounts.get(r.enrollmentId) ?? [], input.feeType.id);
    for (const ym of rideMonths(r, input.session, input.upTo)) {
      const base = { enrollmentId: r.enrollmentId, feeTypeId: input.feeType.id, periodYear: Number(ym.slice(0, 4)), periodMonth: Number(ym.slice(5)), examId: null };
      const key = invoiceKey(base);
      if (taken.has(key)) {
        if (input.existing.has(key)) already++;
        continue;
      }
      taken.add(key);
      const title = invoiceTitle(input.feeType.nameBn, { ym });
      invoices.push({ ...base, title, dueDate: monthDueDate(ym, input.dueDay), ...invoiceLines(fee, `${title} (${r.route}, ${r.stop})`, discount) });
    }
  }
  return { invoices, noFee, already };
}

/** The total of planned invoices. */
export const plannedTotal = (list: readonly PlannedInvoice[]) => fromPaisa(list.reduce((s, i) => s + toPaisa(i.total), 0));
