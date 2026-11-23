// Low SMS credits (US-0.4, T6.3), checked daily by /api/cron/subscriptions: a school with
// fewer than LOW_CREDITS gets one free SMS to its admins — once per top-up: the reminder's
// key carries the id of the school's latest purchase, so after it buys again and runs low
// again, it is reminded again. Schools that are CLOSED, or view-only (they can't send SMS
// anyway), are skipped.
import "server-only";
import { createTranslator } from "next-intl";
import bn from "../../../messages/bn.json";
import { db } from "@/lib/db";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { schoolSubscriptionAt } from "@/server/school/subscription-access";
import { notifyAdmins } from "./admin-notice";
import { LOW_CREDITS } from "./usage";
import { notify } from "@/server/notifications/notify";
import { forSchool } from "@/server/db/school-db";

export const lowCreditKey = (purchaseId: number, phone: string) => `lowcredit:${purchaseId}:${phone}`;

export async function runLowCreditReminders(now = new Date(), { only }: { only?: number[] } = {}) {
  const [schools, setting] = await Promise.all([
    db.school.findMany({
      where: { status: "ACTIVE", setting: { smsCreditBalance: { lt: LOW_CREDITS } }, ...(only ? { id: { in: only } } : {}) },
      select: { id: true, nameBn: true, phone: true, setting: { select: { smsCreditBalance: true } } },
    }),
    db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } }),
  ]);
  const t = createTranslator({ locale: "bn", messages: bn, namespace: "lowCreditSms" });
  let reminded = 0;
  let schoolsLow = 0;
  for (const school of schools) {
    if ((await schoolSubscriptionAt(school.id, now)).readOnly) continue;
    if (!(await schoolFeaturesAt(school.id, now)).has("sms")) continue; // SMS not in its plan: nothing to buy credits for
    schoolsLow++;
    const last = await db.smsCreditTransaction.findFirst({ where: { schoolId: school.id, type: "PURCHASE" }, orderBy: { id: "desc" }, select: { id: true } });
    const balance = school.setting?.smsCreditBalance ?? 0;
    const body = t(balance === 0 ? "empty" : "low", { school: school.nameBn, n: balance }) + (setting?.alertPhone ? t("contact", { phone: setting.alertPhone }) : "");
    reminded += await notifyAdmins(school, body, (phone) => lowCreditKey(last?.id ?? 0, phone), now);
    // T14.3: the bell too, once per top-up
    await notify(forSchool(school.id), { schoolId: school.id, to: { permission: "settings.manage" }, kind: "sms.lowCredit", params: { n: balance }, link: "/admin/sms/send", refKey: `lowcredit:${last?.id ?? 0}` });
  }
  return { low: schoolsLow, reminded };
}
