// The fee desk (ACCOUNTANT / ADMIN): taking fees and the receipts. Used by the layouts of
// /admin/fees/collect and /admin/fees/payments.
import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

export async function FeeDeskLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("feeDeskTabs");
  return (
    <div className="space-y-6">
      <SectionTabs
        label={t("label")}
        tabs={[
          { href: "/admin/fees/collect", label: t("collect") },
          { href: "/admin/fees/payments", label: t("payments") },
        ]}
      />
      {children}
    </div>
  );
}
