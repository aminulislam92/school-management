// The scheduler's machine sync (T23.3, /api/cron/ta-sync every 5 minutes): every school with a
// switched-on machine that is listened to (open, the module, not view-only, not a demo) — new
// students and staff get a PIN and reach the machines, people who left are taken off, names and
// cards follow their changes. Nothing else needs to remember to tell the machines.
import "server-only";
import { db } from "@/lib/db";
import { schoolRefusal } from "./adms-server";
import { syncSchool } from "./people";
import { computeStaffDays, daysToCompute } from "./staff-days";
import { forSchool } from "@/server/db/school-db";
import { toDhakaYmd } from "@/lib/dates";

export async function runMachineSync(now = new Date()) {
  const schools = await db.school.findMany({ where: { attendanceDevices: { some: { isActive: true } } }, select: { id: true, status: true, isDemo: true } });
  const out: { schoolId: number; given: number; put: number; removed: number; staffDays: number }[] = [];
  for (const s of schools) {
    if (await schoolRefusal(s.id, s, now)) continue;
    const synced = await syncSchool(s.id);
    // T23.5: the staff's days from the punches (today, yesterday, and days a late upload touched)
    const sdb = forSchool(s.id);
    let staffDays = 0;
    for (const d of await daysToCompute(sdb, now)) staffDays += await computeStaffDays(sdb, s.id, d, toDhakaYmd(now));
    out.push({ schoolId: s.id, ...synced, staffDays });
  }
  return out;
}
