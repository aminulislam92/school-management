// /admin/settings/website/gallery — the website's photos (several at once, an album, the day; each
// with a caption, changed or removed) and videos (a YouTube or Facebook link and a title, T26.3).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd, ymdOf } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { albumNames, listPhotos, listVideos } from "@/server/school/gallery";
import { MAX_PHOTOS, MAX_VIDEOS, youtubeThumb } from "@/server/school/gallery-schema";
import { fileUrl } from "@/server/storage";
import { GalleryEditor } from "./gallery-editor";

export default async function WebsiteGalleryPage() {
  const t = await getTranslations("websiteSettings.gallery");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/settings/website" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Gallery />
      </Suspense>
    </div>
  );
}

async function Gallery() {
  await requirePermission("settings.manage");
  const { sdb } = await getSchoolDb();
  await connection(); // today, for the date boxes
  const [photos, videos, albums] = await Promise.all([listPhotos(sdb), listVideos(sdb), albumNames(sdb)]);
  return (
    <GalleryEditor
      today={toDhakaYmd(new Date())}
      albums={albums}
      max={{ photos: MAX_PHOTOS, videos: MAX_VIDEOS }}
      photos={photos.map((p) => ({ id: p.id, thumb: fileUrl(p.thumbUrl)!, caption: p.caption ?? "", album: p.album ?? "", takenOn: ymdOf(p.takenOn) }))}
      videos={videos.map((v) => ({
        id: v.id,
        provider: v.provider === "facebook" ? "facebook" as const : "youtube" as const,
        thumb: v.coverUrl ? fileUrl(v.coverUrl) : v.youtubeId ? youtubeThumb(v.youtubeId) : null,
        hasCover: !!v.coverUrl,
        vertical: v.vertical,
        title: v.title,
        takenOn: ymdOf(v.takenOn),
      }))}
    />
  );
}
