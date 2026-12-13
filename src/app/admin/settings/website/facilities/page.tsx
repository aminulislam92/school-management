// /admin/settings/website/facilities — the school's facilities on its website: a picture, a name
// and a few lines each, in order.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { facilitiesAuto, listFacilities, MAX_FACILITIES } from "@/server/school/facilities";
import { setFacilitiesAutoAction } from "@/server/school/facilities-actions";
import { Button } from "@/components/ui/button";
import { fileUrl } from "@/server/storage";
import { FacilitiesEditor } from "./facilities-editor";

export default async function WebsiteFacilitiesPage() {
  const t = await getTranslations("websiteSettings.facilities");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/settings/website" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
        <Facilities />
      </Suspense>
    </div>
  );
}

async function Facilities() {
  await requirePermission("settings.manage");
  const { sdb } = await getSchoolDb();
  const [rows, auto] = await Promise.all([listFacilities(sdb), facilitiesAuto(sdb)]);
  const t = await getTranslations("websiteSettings.facilities");
  return (
    <div className="space-y-6">
    {/* the home page row moving by itself (a card every 4 seconds) */}
    <form action={setFacilitiesAutoAction} className="flex max-w-4xl flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm" id="facilities-auto">
      <label className="flex flex-1 items-start gap-2">
        <input type="checkbox" name="auto" defaultChecked={auto} key={String(auto)} className="mt-1" />
        <span>
          <span className="block font-medium">{t("auto")}</span>
          <span className="block text-muted-foreground">{t("autoHint")}</span>
        </span>
      </label>
      <Button type="submit" size="sm" variant="outline">{t("autoSave")}</Button>
    </form>
    <FacilitiesEditor
      max={MAX_FACILITIES}
      rows={rows.map((f) => ({ id: f.id, name: f.name, description: f.description ?? "", image: fileUrl(f.imageUrl) }))}
    />
    </div>
  );
}
