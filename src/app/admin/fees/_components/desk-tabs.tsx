// The fee desk (ACCOUNTANT / ADMIN): taking fees and the receipts. Used by the layouts of
// /admin/fees/collect, /admin/fees/payments and /admin/fees/library-dues.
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
          { href: "/admin/fees/library-dues", label: t("libraryDues") }, // T16.5: staff's library dues
        ]}
      />
      {children}
    </div>
  );
}
