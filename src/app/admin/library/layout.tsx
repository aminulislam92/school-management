import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

// The library's tabs (T16.0–): finding a member, the books; cards and lending join later.
export default async function LibraryLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("library.tabs");
  return (
    <div className="space-y-6">
      <SectionTabs label={t("label")} exact={["/admin/library"]} tabs={[{ href: "/admin/library", label: t("members") }, { href: "/admin/library/books", label: t("books") }]} />
      {children}
    </div>
  );
}
