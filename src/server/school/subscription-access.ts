// The current school's subscription state for this request (T6.1): what the banner shows,
// and what the write guard checks (`readOnly`, T6.2). Once per request (React cache).
// Call `await connection()` before it: the answer depends on the current time.
import "server-only";
import { cache } from "react";
import { forSchool } from "@/server/db/school-db";
import { subscriptionAccess } from "@/server/services/subscription-state";

/** The same, at any moment (jobs, tests). */
export async function schoolSubscriptionAt(schoolId: number, now: Date) {
  const subs = await forSchool(schoolId).subscription.findMany({
    where: { status: { not: "CANCELLED" } },
    select: { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true },
  });
  return subscriptionAccess(subs, now);
}

export const schoolSubscription = cache((schoolId: number) => schoolSubscriptionAt(schoolId, new Date()));
