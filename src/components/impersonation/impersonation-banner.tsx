// The bar over every school-panel page while the super admin is inside the school (T6.17): whose
// account, until when, and "Leave". Only for that browser (the cookie says so).
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { getCurrentUser, getSession } from "@/server/auth/dal";
import { leaveImpersonationAction } from "@/server/super/impersonate-actions";
import { LeaveButton } from "./leave-button";

export async function ImpersonationBanner() {
  const session = await getSession();
  if (!session?.imp) return null;
  await connection();
  const user = await getCurrentUser();
  const t = await getTranslations("impersonation");
  const format = await getFormatter();
  const until = format.dateTime(new Date(session.imp.until * 1000), { timeStyle: "short", timeZone: "Asia/Dhaka" });
  return (
    <div role="status" id="impersonation-banner" className="flex flex-wrap items-center gap-3 border-b border-violet-400 bg-violet-100 px-4 py-2 text-sm text-violet-950 dark:bg-violet-950 dark:text-violet-50">
      <span>{t("banner", { name: user?.nameBn || user?.nameEn || "—", until })}</span>
      <LeaveButton action={leaveImpersonationAction} label={t("leave")} />
    </div>
  );
}
