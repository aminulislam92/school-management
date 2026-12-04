import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

// The library's tabs (T16.0–): the lending desk, finding a member (and their card), cards for many, the books, the reports (T16.7), the rules.
export default async function LibraryLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("library.tabs");
  return (
    <div className="space-y-6">
      <SectionTabs label={t("label")} exact={["/admin/library"]} tabs={[{ href: "/admin/library/desk", label: t("desk") }, { href: "/admin/library", label: t("members") }, { href: "/admin/library/cards", label: t("cards") }, { href: "/admin/library/books", label: t("books") }, { href: "/admin/library/reports", label: t("reports") }, { href: "/admin/library/settings", label: t("settings") }]} />
      {children}
    </div>
  );
}
