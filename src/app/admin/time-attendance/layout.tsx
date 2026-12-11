import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

// Time attendance's pages (T23): more tabs (the day's board, reports) come with their tasks.
export default async function TimeAttendanceLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("timeAttendance.tabs");
  return (
    <div className="space-y-6">
      <SectionTabs
        label={t("label")}
        tabs={[
          { href: "/admin/time-attendance/staff", label: t("staffDays") },
          { href: "/admin/time-attendance/devices", label: t("devices") },
          { href: "/admin/time-attendance/people", label: t("people") },
          { href: "/admin/time-attendance/settings", label: t("settings") },
        ]}
      />
      {children}
    </div>
  );
}
