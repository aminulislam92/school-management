// Fee setup (ADMIN): fee types, amounts, student discounts and making invoices.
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
          { href: "/admin/fees/discounts", label: t("discounts") },
          { href: "/admin/fees/invoices/generate", label: t("generate") },
          { href: "/admin/fees/transport", label: t("transport") },
        ]}
      />
      {children}
    </div>
  );
}
