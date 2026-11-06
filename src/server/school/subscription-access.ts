// The current school's subscription state for this request (T6.1): what the banner shows,
// and — from T6.2 — what the write guard checks (`readOnly`). Once per request (React cache).
// Call `await connection()` before it: the answer depends on the current time.
import "server-only";
import { cache } from "react";
import { forSchool } from "@/server/db/school-db";
import { subscriptionAccess } from "@/server/services/subscription-state";

export const schoolSubscription = cache(async (schoolId: number) => {
  const subs = await forSchool(schoolId).subscription.findMany({
    where: { status: { not: "CANCELLED" } },
    select: { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true },
  });
  return subscriptionAccess(subs, new Date());
});
