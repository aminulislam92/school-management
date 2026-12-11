// The scheduler's machine sync (T23.3, /api/cron/ta-sync every 5 minutes): every school with a
// switched-on machine that is listened to (open, the module, not view-only, not a demo) — new
// students and staff get a PIN and reach the machines, people who left are taken off, names and
// cards follow their changes. Nothing else needs to remember to tell the machines.
import "server-only";
import { db } from "@/lib/db";
import { schoolRefusal } from "./adms-server";
import { syncSchool } from "./people";
import { computeStaffDays, daysToCompute } from "./staff-days";
import { computeStudentDays, punchSmsNow } from "./student-days";
import { taNotices } from "./notices";
import { forSchool } from "@/server/db/school-db";
import { toDhakaYmd } from "@/lib/dates";

export async function runMachineSync(now = new Date()) {
  const schools = await db.school.findMany({ where: { attendanceDevices: { some: { isActive: true } } }, select: { id: true, status: true, isDemo: true, nameBn: true, nameEn: true } });
  const out: { schoolId: number; given: number; put: number; removed: number; staffDays: number; studentDays: number; sms: number }[] = [];
  for (const s of schools) {
    if (await schoolRefusal(s.id, s, now)) continue;
    const synced = await syncSchool(s.id);
    // T23.5: the staff's days from the punches (today, yesterday, and days a late upload touched)
    const sdb = forSchool(s.id);
    const today = toDhakaYmd(now);
    let staffDays = 0;
    let studentDays = 0;
    let sms = 0;
    for (const d of await daysToCompute(sdb, now)) {
      staffDays += await computeStaffDays(sdb, s.id, d, today);
      // T23.6: the students' too, and today's "reached school" / "left" SMS
      const st = await computeStudentDays(sdb, s.id, d, today);
      studentDays += st.changed;
      if (d === today) {
        const r = await punchSmsNow(sdb, { id: s.id, nameBn: s.nameBn, nameEn: s.nameEn }, d, st, now);
        sms += r.arrived + r.departed;
      }
    }
    // T23.8: the admins' bell (a problem here never stops the next school)
    try {
      await taNotices(sdb, s.id, now);
    } catch (e) {
      console.error("[ta-sync] notices failed", s.id, e);
    }
    out.push({ schoolId: s.id, ...synced, staffDays, studentDays, sms });
  }
  return out;
}
