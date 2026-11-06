// The daily subscription job (US-0.3, T6.1), run by /api/cron/subscriptions (and safe to run
// more often, or after missed days). For every school that isn't CLOSED:
//   1. moves the subscription on: ended → GRACE (7 days), grace over → SUSPENDED (view-only),
//      each change in the school's audit log ("the system" did it: no user)
//   2. reminds the school's admins by SMS — once each, by refKey:
//        ending    7 days or less left (a trial or a paid period), nothing entered after it
//        grace     it ended: 7 days to renew before view-only
//        suspended view-only now
//      Free for the school (credits 0, the platform pays: it is our own reminder to pay us),
//      in the school's SMS log, never at night (waits for 09:00).
// The rules are in src/server/services/subscription-state.ts. Plain `db`: it works across schools.
import "server-only";
import { createTranslator } from "next-intl";
import bn from "../../../messages/bn.json";
import { normalizeBdPhone } from "@/lib/bangla";
import { toDhakaYmd } from "@/lib/dates";
import { db } from "@/lib/db";
import { smsParts } from "@/server/sms/parts";
import { nextMorning } from "@/server/sms/schedule";
import { currentSubscription, nextState, reminderDue, reminderKey, subscriptionAccess, type SubRow } from "@/server/services/subscription-state";

const subSelect = { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true } as const;

/** 09:00–21:00 Dhaka: now. Otherwise the next 09:00. */
export function daytime(now: Date): Date | null {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Dhaka" }).format(now));
  return hour >= 9 && hour < 21 ? null : nextMorning(now);
}

/** The school's active admins' mobiles (their login phone, else their staff record), else the school's own. */
async function adminPhones(schoolId: number, schoolPhone: string | null) {
  const admins = await db.user.findMany({
    where: { schoolId, isActive: true, roles: { some: { role: "ADMIN" } } },
    select: { phone: true, staff: { select: { phone: true } } },
  });
  const phones = new Set(admins.map((a) => normalizeBdPhone(a.phone ?? "") ?? normalizeBdPhone(a.staff?.phone ?? "")).filter((p): p is string => Boolean(p)));
  if (phones.size === 0 && schoolPhone && normalizeBdPhone(schoolPhone)) phones.add(normalizeBdPhone(schoolPhone)!);
  return [...phones];
}

export type SubscriptionJobReport = { schools: number; changed: { schoolId: number; from: string; to: string }[]; reminders: number };

/** `only`: these schools only (tests). */
export async function runSubscriptionJob(now = new Date(), { only }: { only?: number[] } = {}): Promise<SubscriptionJobReport> {
  const [schools, setting] = await Promise.all([
    db.school.findMany({ where: { status: { not: "CLOSED" }, ...(only ? { id: { in: only } } : {}) }, select: { id: true, nameBn: true, phone: true, subscriptions: { select: subSelect } } }),
    db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } }),
  ]);
  // Always Bangla, outside any request (a scheduled job has no visitor and no cookie).
  const t = createTranslator({ locale: "bn", messages: bn, namespace: "subscriptionSms" });
  const day = (d: Date) => toDhakaYmd(d).split("-").reverse().join("-");
  const contact = setting?.alertPhone ? t("contact", { phone: setting.alertPhone }) : "";
  const sendAfter = daytime(now);
  const report: SubscriptionJobReport = { schools: schools.length, changed: [], reminders: 0 };

  for (const school of schools) {
    let subs: SubRow[] = school.subscriptions;
    const { current, hasNext } = currentSubscription(subs, now);
    if (!current) continue;

    const next = nextState(current, now, hasNext);
    if (next) {
      await db.$transaction([
        db.subscription.update({ where: { id: current.id }, data: next }),
        db.auditLog.create({
          data: {
            schoolId: school.id, userId: null, action: "STATUS", entity: "Subscription", entityId: String(current.id),
            before: { status: current.status, graceEndsAt: current.graceEndsAt ? toDhakaYmd(current.graceEndsAt) : null },
            after: { status: next.status, graceEndsAt: next.graceEndsAt ? toDhakaYmd(next.graceEndsAt) : null, by: "subscription job" },
          },
        }),
      ]);
      report.changed.push({ schoolId: school.id, from: current.status, to: next.status });
      subs = subs.map((s) => (s.id === current.id ? { ...s, ...next } : s));
    }

    const access = subscriptionAccess(subs, now);
    const kind = reminderDue(access);
    if (!kind) continue;
    const trial = access.status === "TRIAL" || current.status === "TRIAL";
    const body = `${t(kind, { school: school.nameBn, trial: trial ? "yes" : "no", end: day(current.endsAt), grace: access.graceEndsAt ? day(access.graceEndsAt) : "" })}${contact}`;
    const phones = await adminPhones(school.id, school.phone);
    const keys = phones.map((p) => reminderKey(current.id, kind, p));
    const sent = new Set((await db.smsMessage.findMany({ where: { schoolId: school.id, refKey: { in: keys } }, select: { refKey: true } })).map((m) => m.refKey));
    const fresh = phones.filter((p) => !sent.has(reminderKey(current.id, kind, p)));
    if (fresh.length === 0) continue;
    const { parts } = smsParts(body);
    await db.smsMessage.createMany({
      data: fresh.map((to) => ({ schoolId: school.id, to, body, parts, credits: 0, purpose: "SYSTEM" as const, refKey: reminderKey(current.id, kind, to), sendAfter })),
    });
    report.reminders += fresh.length;
  }
  return report;
}
