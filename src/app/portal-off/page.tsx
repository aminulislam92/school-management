// /portal-off — a student or guardian whose school's plan has no portal (T6.6). Outside /portal
// on purpose: every /portal page refuses them, so this one must not need the portal.
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { LogOut, School } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentSchool } from "@/lib/tenant";
import { logoutAction } from "@/server/auth/actions";
import { NO_INDEX } from "@/server/school/seo-text";

// Private: not for search engines (T19.1).
export const metadata = NO_INDEX;

export default function PortalOffPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <School className="size-8 text-muted-foreground" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </main>
  );
}

async function Body() {
  const t = await getTranslations("upgrade");
  const school = await getCurrentSchool();
  const bn = (await getLocale()) === "bn";
  return (
    <>
      <h1 className="text-xl font-semibold" id="portal-off">{t("portalOffTitle")}</h1>
      <p className="text-sm text-muted-foreground">{t("portalOffText", { school: school ? (bn ? school.nameBn : school.nameEn) : "" })}</p>
      <form action={logoutAction}>
        <Button type="submit" variant="outline"><LogOut className="size-4" />{t("signOut")}</Button>
      </form>
    </>
  );
}
