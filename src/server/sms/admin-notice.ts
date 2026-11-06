// The platform's own SMS to a school's admins (T6.1, T6.3): subscription reminders, low
// credits. Free for the school (credits 0 — they are our reminders, to sell and renew), in
// the school's SMS log, never at night (waits for 09:00), and each one once: its refKey
// (one per phone) is checked before queuing. Plain `db`: called by daily jobs.
import "server-only";
import { normalizeBdPhone } from "@/lib/bangla";
import { db } from "@/lib/db";
import { smsParts } from "./parts";
import { nextMorning } from "./schedule";

/** 09:00–21:00 Dhaka: now. Otherwise the next 09:00. */
export function daytime(now: Date): Date | null {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Dhaka" }).format(now));
  return hour >= 9 && hour < 21 ? null : nextMorning(now);
}

/** The school's active admins' mobiles (their login phone, else their staff record), else the school's own. */
export async function adminPhones(schoolId: number, schoolPhone: string | null) {
  const admins = await db.user.findMany({
    where: { schoolId, isActive: true, roles: { some: { role: "ADMIN" } } },
    select: { phone: true, staff: { select: { phone: true } } },
  });
  const phones = new Set(admins.map((a) => normalizeBdPhone(a.phone ?? "") ?? normalizeBdPhone(a.staff?.phone ?? "")).filter((p): p is string => Boolean(p)));
  if (phones.size === 0 && schoolPhone && normalizeBdPhone(schoolPhone)) phones.add(normalizeBdPhone(schoolPhone)!);
  return [...phones];
}

/** Queues `body` to every admin who hasn't had `keyFor(phone)` yet. Returns how many were queued. */
export async function notifyAdmins(school: { id: number; phone: string | null }, body: string, keyFor: (phone: string) => string, now: Date): Promise<number> {
  const phones = await adminPhones(school.id, school.phone);
  if (phones.length === 0) return 0;
  const sent = new Set((await db.smsMessage.findMany({ where: { schoolId: school.id, refKey: { in: phones.map(keyFor) } }, select: { refKey: true } })).map((m) => m.refKey));
  const fresh = phones.filter((p) => !sent.has(keyFor(p)));
  if (fresh.length === 0) return 0;
  const { parts } = smsParts(body);
  const sendAfter = daytime(now);
  await db.smsMessage.createMany({
    data: fresh.map((to) => ({ schoolId: school.id, to, body, parts, credits: 0, purpose: "SYSTEM" as const, refKey: keyFor(to), sendAfter })),
  });
  return fresh.length;
}
