// The bar over every page of a demo school (T22.2): the panel, the portal and the website — so a
// visitor knows the data is made up, nothing is really sent or paid, and it all goes back each night.
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { resetSoon } from "@/server/demo/demo-schedule-status";
import { getCurrentSchool } from "@/lib/tenant";

export async function DemoBanner() {
  const school = await getCurrentSchool();
  if (!school?.isDemo) return null;
  const t = await getTranslations("demoSchool");
  await connection(); // the reset's time depends on now (T22.6)
  const soon = await resetSoon(school.id, new Date());
  return (
    <>
      <div role="note" id="demo-banner" className="border-b border-amber-400 bg-amber-100 px-4 py-1.5 text-center text-sm text-amber-950 print:hidden dark:bg-amber-950 dark:text-amber-50">
        {t("banner")}
      </div>
      {soon && (
        <div role="alert" id="demo-reset-soon" className="border-b border-red-400 bg-red-100 px-4 py-1.5 text-center text-sm font-medium text-red-950 print:hidden dark:bg-red-950 dark:text-red-50">
          {"running" in soon ? t("resetRunning") : t("resetSoon", { n: soon.minutes })}
        </div>
      )}
    </>
  );
}
