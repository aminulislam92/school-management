import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

// More tabs (SMS, grade scales) are added as their tasks are done.
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("settingsTabs");
  return (
    <div className="space-y-6">
      <SectionTabs
        label={t("label")}
        tabs={[
          { href: "/admin/settings/school", label: t("school") },
          { href: "/admin/settings/general", label: t("general") },
          { href: "/admin/settings/late-fees", label: t("lateFees") },
          { href: "/admin/settings/payments", label: t("payments") },
          { href: "/admin/settings/website", label: t("website") },
          { href: "/admin/settings/certificates", label: t("certificates") },
        ]}
      />
      {children}
    </div>
  );
}
