// Pieces shared by the leave pages (T8): the tabs (admins see all four), the status badge,
// and how a range of days is written.
import { getFormatter, getTranslations } from "next-intl/server";
import type { LeaveStatus } from "@prisma/client";
import { cn } from "cn";
import { SectionTabs } from "@/components/shell/section-tabs";
import { dateOnly } from "@/lib/dates";

export async function LeaveTabs({ admin }: { admin: boolean }) {
  const t = await getTranslations("leave.tabs");
  const tabs = [{ href: "/admin/leave", label: t("mine") }];
  if (admin) {
    tabs.push(
      { href: "/admin/leave/requests", label: t("requests") },
      { href: "/admin/leave/balances", label: t("balances") },
      { href: "/admin/leave/types", label: t("types") },
    );
  }
  // "/admin/leave" would also light up on the pages below it: give the tabs exact matches
  return tabs.length > 1 ? <SectionTabs label={t("label")} tabs={tabs} exact={["/admin/leave"]} /> : null;
}

const STATUS_STYLE: Record<LeaveStatus, string> = {
  PENDING: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  APPROVED: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  DECLINED: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  CANCELLED: "bg-muted text-muted-foreground",
};

export async function StatusBadge({ status }: { status: LeaveStatus }) {
  const t = await getTranslations("leave.status");
  return <span className={cn("inline-block rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_STYLE[status])}>{t(status)}</span>;
}

/** "২৪ নভে – ২৬ নভে ২০২৬" / one day: "২৪ নভে ২০২৬". */
export async function rangeText(from: string, to: string) {
  const format = await getFormatter();
  const opts = { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" } as const;
  if (from === to) return format.dateTime(dateOnly(from), opts);
  return format.dateTimeRange(dateOnly(from), dateOnly(to), opts);
}
