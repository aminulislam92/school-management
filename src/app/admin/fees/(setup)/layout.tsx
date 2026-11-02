// Fee setup (ADMIN): fee types and amounts. Discounts join these tabs in T3.6.
import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

export default async function FeeSetupLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("feeSetupTabs");
  return (
    <div className="space-y-6">
      <SectionTabs
        label={t("label")}
        tabs={[
          { href: "/admin/fees/types", label: t("types") },
          { href: "/admin/fees/structures", label: t("structures") },
        ]}
      />
      {children}
    </div>
  );
}
