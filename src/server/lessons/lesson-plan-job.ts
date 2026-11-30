// The families' class-plan notice (T15.4, /api/cron/lesson-plans, every day 18:00 Dhaka). On Friday
// evening it tells each section's families that the coming week's plans are out; on other days it
// tells about the running week, so plans published late (or a section's first plans midweek) are
// still announced. Once per child and week (the refKey), so running it twice or every day is safe.
// Only schools whose plan has both the class-plan module and the portal (T6.6).
import "server-only";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { notifyWeekPlans } from "@/server/notifications/portal-events";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { weekToTell } from "@/server/services/lesson-plan";
import { sectionsWithPlans } from "./lesson-plans";

/** `only`: these schools (the tests); otherwise every active school. */
export async function runLessonPlanNotices(today: string, now = new Date(), only?: readonly number[]) {
  const saturday = weekToTell(today);
  const schools = await db.school.findMany({ where: { status: "ACTIVE", ...(only ? { id: { in: [...only] } } : {}) }, select: { id: true, code: true } });
  const report: { school: string; sections: number; told: number }[] = [];
  for (const s of schools) {
    const features = await schoolFeaturesAt(s.id, now);
    if (!features.has("lessonplan") || !features.has("portal")) continue;
    const sdb = forSchool(s.id);
    const sections = await sectionsWithPlans(sdb, saturday);
    if (!sections.length) continue;
    let told = 0;
    for (const x of sections) told += await notifyWeekPlans(sdb, s.id, { sectionId: x.sectionId, saturday, subjects: x.subjects, at: now });
    report.push({ school: s.code, sections: sections.length, told });
  }
  return { week: saturday, schools: report };
}
