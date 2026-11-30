// POST /api/cron/lesson-plans — run every day at 18:00 Dhaka time by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/lesson-plans
// Tells families that their section's class plans for the week are out (T15.4,
// src/server/lessons/lesson-plan-job.ts). Safe to run more than once a day.
import { toDhakaYmd } from "@/lib/dates";
import { isCronRequest } from "@/server/cron-auth";
import { runLessonPlanNotices } from "@/server/lessons/lesson-plan-job";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runLessonPlanNotices(toDhakaYmd(new Date()));
  return Response.json({ ok: true, week: report.week, told: report.schools.reduce((s, r) => s + r.told, 0), schools: report.schools });
}
