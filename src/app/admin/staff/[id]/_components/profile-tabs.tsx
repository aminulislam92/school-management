// The staff profile's tabs (T11.2): the overview, then each part of the PDS on its own page.
import { getTranslations } from "next-intl/server";
import { SectionTabs } from "@/components/shell/section-tabs";

export const PROFILE_TABS = ["personal", "job", "education", "training", "experience", "documents", "bank"] as const;

export async function ProfileTabs({ staffId }: { staffId: number }) {
  const t = await getTranslations("staffProfile.tabs");
  const base = `/admin/staff/${staffId}`;
  return (
    <SectionTabs
      label={t("label")}
      exact={[base]}
      tabs={[{ href: base, label: t("overview") }, ...PROFILE_TABS.map((k) => ({ href: `${base}/${k}`, label: t(k) }))]}
    />
  );
}
