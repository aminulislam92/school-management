// /admin/settings/website — the school's public home page (T6.8): colour, words, the head's
// message, and the banner and head's photo. Everything here is public on the school's site.
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { getWebsite } from "@/server/school/website";
import { fileUrl } from "@/server/storage";
import { ImageUpload } from "../school/image-upload";
import { WebsiteForm } from "./website-form";

export default async function WebsiteSettingsPage() {
  const t = await getTranslations("websiteSettings");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[40rem] w-full max-w-4xl" />}>
        <Website />
      </Suspense>
    </div>
  );
}

async function Website() {
  await requirePermission("settings.manage");
  const { sdb } = await getSchoolDb();
  const w = await getWebsite(sdb);
  const s = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_18rem]">
      <WebsiteForm
        initial={{
          theme: w?.theme ?? "green", tagline: s(w?.tagline), about: s(w?.about), foundedYear: s(w?.foundedYear),
          headName: s(w?.headName), headTitle: s(w?.headTitle), headMessage: s(w?.headMessage),
          showTeachers: (w?.showTeachers ?? true) ? "on" : "", showStats: (w?.showStats ?? true) ? "on" : "",
        }}
      />
      <div className="space-y-6">
        <ImageUpload kind="siteBanner" url={fileUrl(w?.bannerUrl)} />
        <ImageUpload kind="siteHead" url={fileUrl(w?.headPhotoUrl)} />
      </div>
    </div>
  );
}
