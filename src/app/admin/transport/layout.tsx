import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

// Transport's tabs (T17.1–): routes (with their stops), vehicles.
export default async function TransportLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("transport.tabs");
  return (
    <div className="space-y-6">
      <SectionTabs label={t("label")} tabs={[{ href: "/admin/transport/routes", label: t("routes") }, { href: "/admin/transport/vehicles", label: t("vehicles") }]} />
      {children}
    </div>
  );
}
