// The super admin's dashboard numbers (US-0.5, T6.4), worked out from plain rows so they have
// unit tests. Each open school (School.status ACTIVE) lands in exactly one group, by what
// its subscription means today (services/subscription-state.ts):
//   trial      on a trial, more than 7 days left
//   paid       on a paid subscription, more than 7 days left
//   ending     7 days or less left (trial or paid), nothing entered after it — call them
//   grace      ended, still working for a few days — call them now
//   viewOnly   SUSPENDED: view-only until they pay
//   none       no subscription at all (old data) — give them one
import { currentSubscription, subscriptionAccess, type Access, type SubRow } from "./subscription-state";

export type Group = "trial" | "paid" | "ending" | "grace" | "viewOnly" | "none";
export const GROUPS: readonly Group[] = ["paid", "trial", "ending", "grace", "viewOnly", "none"];

type PlanRow = { price: string; billingCycle: "MONTHLY" | "YEARLY" };
export type SchoolSubs = { id: number; subs: (SubRow & { plan: PlanRow })[] };

export function groupOf(access: Access): Group {
  switch (access.phase) {
    case "none": return "none";
    case "suspended": return "viewOnly";
    case "grace": return "grace";
    case "ending": return "ending";
    default: return access.status === "TRIAL" ? "trial" : "paid";
  }
}

/** A plan's price per month in paisa (a yearly plan counts a twelfth). */
export const monthlyPaisa = (p: PlanRow) => Math.round((Number(p.price) * 100) / (p.billingCycle === "YEARLY" ? 12 : 1));

export function platformSummary(schools: readonly SchoolSubs[], now: Date) {
  const counts = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<Group, number>;
  const each = schools.map((s) => {
    const access = subscriptionAccess(s.subs, now);
    const group = groupOf(access);
    counts[group]++;
    // the subscription that decides today, for its plan's price
    const { current } = currentSubscription(s.subs, now);
    return { id: s.id, group, access, plan: current?.plan ?? null };
  });
  // What the paying schools bring in every month (paid and about to renew; not trials).
  const mrrPaisa = each.filter((e) => e.plan && (e.group === "paid" || (e.group === "ending" && e.access.status === "ACTIVE"))).reduce((t, e) => t + monthlyPaisa(e.plan!), 0);
  // Whom to call, most urgent first: view-only, then grace (fewest days), then ending.
  const order: Record<Group, number> = { viewOnly: 0, grace: 1, ending: 2, none: 3, trial: 9, paid: 9 };
  const watch = each
    .filter((e) => order[e.group] < 9)
    .sort((a, b) => order[a.group] - order[b.group] || (a.access.daysLeft ?? 0) - (b.access.daysLeft ?? 0));
  return { counts, mrrPaisa, watch };
}
