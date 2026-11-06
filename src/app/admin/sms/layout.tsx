import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

export default async function SmsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("smsTabs");
  return (
    <div className="space-y-6">
      <SectionTabs
        label={t("label")}
        tabs={[
          { href: "/admin/sms/send", label: t("send") },
          { href: "/admin/sms/logs", label: t("logs") },
          { href: "/admin/sms/templates", label: t("templates") },
        ]}
      />
      {children}
    </div>
  );
}
