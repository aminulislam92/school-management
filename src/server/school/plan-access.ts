// The modules the current school's plan switches on (T6.6), once per request (React cache).
// The plan of the subscription that decides today (services/subscription-state.ts); a school
// with no subscription keeps everything. Call `await connection()` first in a page.
import "server-only";
import { cache } from "react";
import { forSchool } from "@/server/db/school-db";
import { ALL_FEATURES, featureSet } from "@/server/services/plan-features";
import { currentSubscription } from "@/server/services/subscription-state";
import type { PlanFeature } from "@/server/super/plan-schema";

/** At any moment (jobs, tests). */
export async function schoolFeaturesAt(schoolId: number, now: Date): Promise<ReadonlySet<PlanFeature>> {
  const subs = await forSchool(schoolId).subscription.findMany({
    where: { status: { not: "CANCELLED" } },
    select: { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true, plan: { select: { features: true } } },
  });
  const { current } = currentSubscription(subs, now);
  return current ? featureSet(current.plan.features) : ALL_FEATURES;
}

export const schoolFeatures = cache((schoolId: number) => schoolFeaturesAt(schoolId, new Date()));

export async function schoolHas(schoolId: number, feature: PlanFeature): Promise<boolean> {
  return (await schoolFeatures(schoolId)).has(feature);
}
