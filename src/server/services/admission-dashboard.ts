// T10.1: the admission dashboard's numbers, from a circular's applications. Pure; money in paisa.
//   funnel    per class: seats → applied → fee paid → accepted → chosen → confirmed → admitted → seats left
//   daily     applications per Dhaka day, every day of the window up to today (0 included)
//   money     application fees taken online / in cash / still owed; admission fees taken online
//   people    boys and girls, and where they live (upazila), the most first
import { addDays } from "@/lib/dates";
import { fromPaisa, toPaisa, type Money } from "./fees";

export type DashPayment = { purpose: "APPLICATION" | "ADMISSION"; status: string; method: string; amount: Money };
export type DashApp = {
  seatId: number; status: string; gender: string; day: string; upazila: number | null; fee: Money;
  confirmed: boolean; payments: DashPayment[];
};
export type FunnelRow = { applied: number; feePaid: number; accepted: number; chosen: number; confirmed: number; admitted: number };

const ONLINE = ["SSLCOMMERZ", "BKASH_PGW", "SPG", "BKASH", "NAGAD", "ROCKET"]; // a gateway, or an old Send Money TrxID the office checked
const AFTER_ACCEPT = ["PAID", "SELECTED", "WAITING", "NOT_SELECTED", "ADMITTED"];

const appFeePaid = (a: DashApp) => a.payments.some((p) => p.purpose === "APPLICATION" && p.status === "VERIFIED");

export function funnel(apps: readonly DashApp[]): FunnelRow {
  return {
    applied: apps.length,
    feePaid: apps.filter((a) => toPaisa(a.fee) > 0 && appFeePaid(a)).length,
    accepted: apps.filter((a) => AFTER_ACCEPT.includes(a.status)).length,
    chosen: apps.filter((a) => a.status === "SELECTED" || a.status === "ADMITTED").length,
    confirmed: apps.filter((a) => a.confirmed || a.status === "ADMITTED").length,
    admitted: apps.filter((a) => a.status === "ADMITTED").length,
  };
}

/** Applications per day from `from` to `to` (both "YYYY-MM-DD"), every day; at most 120 days, the latest kept. */
export function daily(days: readonly string[], from: string, to: string): { day: string; n: number }[] {
  if (to < from) return [];
  const count = new Map<string, number>();
  for (const d of days) count.set(d, (count.get(d) ?? 0) + 1);
  const out: { day: string; n: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ day: d, n: count.get(d) ?? 0 });
  return out.slice(-120);
}

export function money(apps: readonly DashApp[]): { online: Money; cash: Money; due: Money; dueCount: number; admissionOnline: Money; admissionCount: number } {
  let online = 0, cash = 0, due = 0, dueCount = 0, admission = 0, admissionCount = 0;
  for (const a of apps) {
    for (const p of a.payments) {
      if (p.status !== "VERIFIED") continue;
      if (p.purpose === "ADMISSION") {
        admission += toPaisa(p.amount);
        admissionCount++;
      } else if (p.method === "CASH") cash += toPaisa(p.amount);
      else if (ONLINE.includes(p.method)) online += toPaisa(p.amount);
    }
    // owed: still waiting to be accepted, with a fee and nothing verified
    if (a.status === "SUBMITTED" && toPaisa(a.fee) > 0 && !appFeePaid(a)) {
      due += toPaisa(a.fee);
      dueCount++;
    }
  }
  return { online: fromPaisa(online), cash: fromPaisa(cash), due: fromPaisa(due), dueCount, admissionOnline: fromPaisa(admission), admissionCount };
}

/** How many of each gender; and the upazilas with most applications (the rest summed as `others`). */
export function people(apps: readonly DashApp[], top = 8) {
  const gender = { MALE: 0, FEMALE: 0, OTHER: 0 } as Record<string, number>;
  const area = new Map<number, number>();
  let unknown = 0;
  for (const a of apps) {
    gender[a.gender] = (gender[a.gender] ?? 0) + 1;
    if (a.upazila) area.set(a.upazila, (area.get(a.upazila) ?? 0) + 1);
    else unknown++;
  }
  const sorted = [...area.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]);
  return {
    gender,
    areas: sorted.slice(0, top).map(([upazila, n]) => ({ upazila, n })),
    others: sorted.slice(top).reduce((s, [, n]) => s + n, 0),
    unknown,
  };
}
