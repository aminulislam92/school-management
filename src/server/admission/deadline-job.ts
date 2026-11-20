// The daily admission reminder (T10.2, /api/cron/admission-reminders, 10:00 Dhaka): every chosen
// child not yet admitted gets an SMS two days before their last day and on the day itself. Safe
// to run more than once a day: each reminder's refKey (child, day, kind) sends it only once.
import "server-only";
import { addDays, dateOnly, ymdOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { REMIND_DAYS_BEFORE, reminderDue } from "@/server/services/admission-deadline";
import { admissionResultSms, tryAutoSms } from "@/server/sms/auto";

export const reminderKey = (applicationId: number, admitBy: string, kind: "before" | "lastDay") => `adm-remind:${applicationId}:${admitBy}:${kind}`;

export async function runAdmissionReminders(today: string) {
  const schools = await db.school.findMany({ where: { status: "ACTIVE" }, select: { id: true, code: true, nameBn: true, nameEn: true, phone: true } });
  const report: { school: string; reminders: number; status: string }[] = [];
  const days = [dateOnly(today), dateOnly(addDays(today, REMIND_DAYS_BEFORE))];
  for (const s of schools) {
    if (!(await schoolFeaturesAt(s.id, new Date())).has("admission")) continue; // not in the plan (T6.6)
    const sdb = forSchool(s.id);
    const apps = await sdb.admissionApplication.findMany({
      where: { status: "SELECTED", studentId: null, confirmedAt: null, admitBy: { in: days }, seat: { resultAt: { not: null } } }, // paid online (T10.3): no reminder
      select: { id: true, appNo: true, phone: true, admitBy: true, seat: { select: { id: true, class: { select: { nameBn: true, nameEn: true } } } } },
    });
    if (!apps.length) continue;
    // one SMS batch per class (the text names the class)
    const bySeat = new Map<number, typeof apps>();
    for (const a of apps) bySeat.set(a.seat.id, [...(bySeat.get(a.seat.id) ?? []), a]);
    let sent = 0;
    let status = "nothing";
    for (const list of bySeat.values()) {
      const items = list.flatMap((a) => {
        const by = ymdOf(a.admitBy!);
        const due = reminderDue(by, today);
        return due ? [{ to: a.phone, appNo: a.appNo, kind: due === "before" ? ("REMIND" as const) : ("LAST_DAY" as const), place: null, admitBy: by, refKey: reminderKey(a.id, by, due) }] : [];
      });
      const r = await tryAutoSms(() => admissionResultSms(sdb, s, list[0].seat.class, items));
      if (r.status === "queued") sent += r.queued;
      status = r.status === "queued" || status === "queued" ? "queued" : r.status;
    }
    report.push({ school: s.code, reminders: sent, status });
  }
  return report;
}
