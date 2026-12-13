// /admin/settings/website/side-links — the "important links" columns beside the school's public
// pages on wide screens: shown or not, and what each side lists, in which order.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { sideColumns } from "@/server/school/side-columns";
import { siteNav } from "@/server/school/website";
import { SIDE_KEYS, sideAvailable } from "@/server/school/side-links";
import { SideLinksEditor } from "./side-links-editor";

export default async function WebsiteSideLinksPage() {
  const t = await getTranslations("websiteSettings.sideLinks");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/settings/website" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <SideLinks />
      </Suspense>
    </div>
  );
}

async function SideLinks() {
  await requirePermission("settings.manage");
  const { school } = await getSchoolDb();
  await connection(); // what the site has open now (online admission …)
  const [cols, nav] = await Promise.all([sideColumns(school.id), siteNav(school.id, new Date())]);
  const ctx = { ...nav, board: cols.board };
  return (
    <SideLinksEditor
      on={cols.on} left={cols.left} right={cols.right} board={cols.board}
      notNow={SIDE_KEYS.filter((k) => !sideAvailable(k, ctx))}
    />
  );
}
