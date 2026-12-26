// /admin/settings/website — the school's public home page (T6.8): colour, words, the head's
// and the managing committee president's messages, the slider's pictures and their photos. Everything here is public on the school's site.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/dal";
import { getWebsite, listSlides, MAX_SLIDES } from "@/server/school/website";
import { fileUrl } from "@/server/storage";
import { ImageUpload } from "../school/image-upload";
import { SlidesManager } from "./slides-manager";
import { SliderSettingsForm } from "./slider-settings-form";
import { SignboardForm } from "./signboard-form";
import { signboardBorderOf } from "@/server/school/signboard";
import { themeStyle } from "@/app/_site/site-chrome";
import { sliderEffectOf, sliderSecondsOf } from "@/server/school/slider-settings";
import { WebsiteForm } from "./website-form";
import { ResultSearchForm } from "./result-search-form";
import { GoogleVerificationForm } from "./google-verification-form";
import { publicResultsSettings } from "@/server/results/public-results";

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
  const t = await getTranslations("websiteSettings");
  await requirePermission("settings.manage");
  const { sdb, school } = await getSchoolDb();
  const [w, slides, results, platform] = await Promise.all([getWebsite(sdb), listSlides(sdb), publicResultsSettings(sdb), db.platformSetting.findUnique({ where: { id: 1 }, select: { googleSaEmail: true } })]);
  const account = platform?.googleSaEmail ?? null; // the platform's Google account, for the school's own domain (T19.7)
  const s = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_18rem]">
      <WebsiteForm
        initial={{
          theme: w?.theme ?? "green", tagline: s(w?.tagline), about: s(w?.about), foundedYear: s(w?.foundedYear),
          headName: s(w?.headName), headTitle: s(w?.headTitle), headMessage: s(w?.headMessage),
          chairName: s(w?.chairName), chairTitle: s(w?.chairTitle), chairMessage: s(w?.chairMessage),
          officeHours: s(w?.officeHours), mapQuery: s(w?.mapQuery), facebookUrl: s(w?.facebookUrl), youtubeUrl: s(w?.youtubeUrl),
          showTeachers: (w?.showTeachers ?? true) ? "on" : "", showStats: (w?.showStats ?? true) ? "on" : "",
        }}
      />
      <div className="space-y-6">
        <Link href="/admin/settings/website/popups" id="popups-link" className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm hover:bg-muted/50">
          <span>
            <span className="block font-medium">{t("popups.title")}</span>
            <span className="text-muted-foreground">{t("popups.short")}</span>
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </Link>
        <Link href="/admin/settings/website/facilities" id="facilities-link" className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm hover:bg-muted/50">
          <span>
            <span className="block font-medium">{t("facilities.title")}</span>
            <span className="text-muted-foreground">{t("facilities.short")}</span>
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </Link>
        <Link href="/admin/settings/website/side-links" id="side-links-link" className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm hover:bg-muted/50">
          <span>
            <span className="block font-medium">{t("sideLinks.title")}</span>
            <span className="text-muted-foreground">{t("sideLinks.short")}</span>
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </Link>
        <Link href="/admin/settings/website/gallery" id="gallery-link" className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm hover:bg-muted/50">
          <span>
            <span className="block font-medium">{t("gallery.title")}</span>
            <span className="text-muted-foreground">{t("gallery.short")}</span>
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </Link>
        <Link href="/admin/settings/website/committee" id="committee-link" className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm hover:bg-muted/50">
          <span>
            <span className="block font-medium">{t("committee.title")}</span>
            <span className="text-muted-foreground">{t("committee.short")}</span>
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </Link>
        <Link href="/admin/settings/website/people" id="people-link" className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm hover:bg-muted/50">
          <span>
            <span className="block font-medium">{t("people.title")}</span>
            <span className="text-muted-foreground">{t("people.short")}</span>
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </Link>
        <SlidesManager slides={slides.map((x) => ({ id: x.id, url: fileUrl(x.imageUrl)!, caption: x.caption ?? "" }))} max={MAX_SLIDES} />
        <SliderSettingsForm effect={sliderEffectOf(w?.sliderEffect)} seconds={sliderSecondsOf(w?.sliderSeconds)} />
        <SignboardForm border={signboardBorderOf(w?.signboardBorder)} theme={themeStyle(w?.theme)} />
        <ResultSearchForm on={results.on} needDob={results.needDob} showMarks={results.showMarks} />
        {school.customDomain && <GoogleVerificationForm code={w?.googleVerification ?? ""} domain={school.customDomain} account={account} />}
        <ImageUpload kind="siteHead" url={fileUrl(w?.headPhotoUrl)} />
        <ImageUpload kind="siteChair" url={fileUrl(w?.chairPhotoUrl)} />
      </div>
    </div>
  );
}
