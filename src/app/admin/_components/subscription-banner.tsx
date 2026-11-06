// The subscription notice above every school-panel page (US-0.3, T6.1):
//   ending     admins only: 7 days or less left
//   grace      admins only: it ended, the days left before view-only
//   suspended  everyone: view-only — pages open, nothing new is saved (T6.2 blocks the saves)
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { AlertTriangle, Clock, Lock } from "lucide-react";
import { cn } from "cn";
import { db } from "@/lib/db";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { schoolSubscription } from "@/server/school/subscription-access";

export async function SubscriptionBanner() {
  const [school, user] = await Promise.all([getCurrentSchool(), getCurrentUser()]);
  if (!school || !user) return null;
  await connection(); // depends on today
  const access = await schoolSubscription(school.id);
  const admin = user.roles.includes("ADMIN");
  if (access.phase === "none" || access.phase === "ok") return null;
  if (access.phase !== "suspended" && !admin) return null;

  const t = await getTranslations("subscriptionBanner");
  const format = await getFormatter();
  const day = (d: Date | null) => (d ? format.dateTime(d, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) : "");
  // The platform's number to call for renewal (the super admin's alert phone). Not school data.
  const contact = admin ? ((await db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } }))?.alertPhone ?? null) : null;
  const how = admin ? (contact ? t("call", { phone: contact }) : t("callUs")) : t("tellAdmin");

  const look = {
    ending: { Icon: Clock, cls: "border-sky-500/40 bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-100", text: t("ending", { n: access.daysLeft ?? 0, end: day(access.endsAt) }) },
    grace: { Icon: AlertTriangle, cls: "border-amber-500/50 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100", text: t("grace", { end: day(access.endsAt), n: access.daysLeft ?? 0, until: day(access.graceEndsAt) }) },
    suspended: { Icon: Lock, cls: "border-destructive/50 bg-destructive/10 text-destructive", text: t("suspended") },
  }[access.phase];
  return (
    <div id="subscription-banner" data-phase={access.phase} role={access.phase === "suspended" ? "alert" : "status"} className={cn("flex items-start gap-2 border-b px-4 py-2 text-sm md:px-6 print:hidden", look.cls)}>
      <look.Icon className="mt-0.5 size-4 shrink-0" />
      <p>
        {look.text} {how}
      </p>
    </div>
  );
}
