// The scheduler's machine sync (T23.3, /api/cron/ta-sync every 5 minutes): every school with a
// switched-on machine that is listened to (open, the module, not view-only, not a demo) — new
// students and staff get a PIN and reach the machines, people who left are taken off, names and
// cards follow their changes. Nothing else needs to remember to tell the machines.
import "server-only";
import { db } from "@/lib/db";
import { schoolRefusal } from "./adms-server";
import { syncSchool } from "./people";

export async function runMachineSync(now = new Date()) {
  const schools = await db.school.findMany({ where: { attendanceDevices: { some: { isActive: true } } }, select: { id: true, status: true, isDemo: true } });
  const out: { schoolId: number; given: number; put: number; removed: number }[] = [];
  for (const s of schools) {
    if (await schoolRefusal(s.id, s, now)) continue;
    out.push({ schoolId: s.id, ...(await syncSchool(s.id)) });
  }
  return out;
}
