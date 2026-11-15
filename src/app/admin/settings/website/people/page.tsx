// /admin/settings/website/people — who of the teachers and staff the school's website shows, as a
// teacher or other staff, in which order, and for whom the photo and the phone number are shown
// (both off until ticked). Photos are added on each person's staff page.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { peopleSettings } from "@/server/school/site-people";
import { signedFileUrl } from "@/server/storage/signed-url";
import { PeopleForm } from "./people-form";

export default async function WebsitePeoplePage() {
  const t = await getTranslations("websiteSettings.people");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/settings/website" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <People />
      </Suspense>
    </div>
  );
}

async function People() {
  await requirePermission("settings.manage");
  const { sdb } = await getSchoolDb();
  await connection(); // the photos' signed addresses use the current time
  const rows = await peopleSettings(sdb);
  return (
    <PeopleForm
      rows={rows.map((r) => ({
        id: r.id, name: r.nameBn || r.nameEn, designation: r.designation, photo: signedFileUrl(r.photoUrl),
        category: r.category, onWebsite: r.onWebsite, sitePhoto: r.sitePhoto, sitePhone: r.sitePhone, siteOrder: r.siteOrder,
      }))}
    />
  );
}
