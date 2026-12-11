import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

// Time attendance's pages (T23): today, the staff's days, a section's day, the month, machines, people, rules.
export default async function TimeAttendanceLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("timeAttendance.tabs");
  return (
    <div className="space-y-6">
      <SectionTabs
        label={t("label")}
        exact={["/admin/time-attendance"]}
        tabs={[
          { href: "/admin/time-attendance", label: t("today") },
          { href: "/admin/time-attendance/staff", label: t("staffDays") },
          { href: "/admin/time-attendance/students", label: t("students") },
          { href: "/admin/time-attendance/monthly", label: t("monthly") },
          { href: "/admin/time-attendance/devices", label: t("devices") },
          { href: "/admin/time-attendance/people", label: t("people") },
          { href: "/admin/time-attendance/settings", label: t("settings") },
        ]}
      />
      {children}
    </div>
  );
}
