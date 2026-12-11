// The bar over every page of a demo school (T22.2): the panel, the portal and the website — so a
// visitor knows the data is made up, nothing is really sent or paid, and it all goes back each night.
import { getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";

export async function DemoBanner() {
  const school = await getCurrentSchool();
  if (!school?.isDemo) return null;
  const t = await getTranslations("demoSchool");
  return (
    <div role="note" id="demo-banner" className="border-b border-amber-400 bg-amber-100 px-4 py-1.5 text-center text-sm text-amber-950 print:hidden dark:bg-amber-950 dark:text-amber-50">
      {t("banner")}
    </div>
  );
}
