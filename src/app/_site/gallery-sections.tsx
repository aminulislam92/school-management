// The photo and video galleries on a school's public pages: the home page's two sliding rows
// (newest first, "see all" to /gallery; the photos move by themselves) and /gallery's grids. Videos: YouTube or Facebook (T26.5). Server side: dates written out here.
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import type { GalleryPhotoRow, GalleryVideoRow } from "@/server/school/gallery";
import { facebookEmbed, youtubeEmbed, youtubeThumb } from "@/server/school/gallery-schema";
import { fileUrl } from "@/server/storage";
import { SectionHeading } from "./alpona";
import { PhotoGallery, VideoGallery, type GalleryLabels, type ViewVideo } from "./gallery-view";

export async function GallerySections({ photos, videos, layout, counts, headingLevel = "h2" }: {
  photos: GalleryPhotoRow[]; videos: GalleryVideoRow[]; layout: "row" | "grid"; counts?: { photos: number; videos: number }; headingLevel?: "h1" | "h2";
}) {
  const t = await getTranslations("site.gallery");
  const format = await getFormatter();
  const day = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: "UTC" });
  const labels = (row: string): GalleryLabels => ({ close: t("close"), prev: t("prev"), next: t("next"), of: t("of", { n: "{n}", all: "{all}" }), open: t("open"), play: t("play"), row, dot: t.raw("dot") as string, dots: t("dots"), openOnFacebook: t("openOnFacebook") }); // "dot" kept raw: each dot puts its own number in {n}
  const H = headingLevel;
  const head = (title: string, n: number | undefined, shown: number, id: string) => (
    <div className="mb-5 flex items-end justify-between gap-4">
      <SectionHeading id={id} as={H}>{title}</SectionHeading>
      {n !== undefined && n > shown && (
        <Link href="/gallery" className="shrink-0 text-sm font-medium text-[var(--site-main)] underline-offset-4 hover:underline">{t("all", { n })}</Link>
      )}
    </div>
  );
  return (
    <>
      {photos.length > 0 && (
        <section aria-labelledby="photos-title" id="site-photos" className="mb-12 last:mb-0">
          {head(t("photos"), counts?.photos, photos.length, "photos-title")}
          <PhotoGallery layout={layout} labels={labels(t("photos"))}
            photos={photos.map((p) => ({ id: p.id, thumb: fileUrl(p.thumbUrl)!, full: fileUrl(p.imageUrl)!, caption: p.caption, album: p.album, day: day(p.takenOn) }))} />
        </section>
      )}
      {videos.length > 0 && (
        <section aria-labelledby="videos-title" id="site-videos" className="mb-12 last:mb-0">
          {head(t("videos"), counts?.videos, videos.length, "videos-title")}
          <VideoGallery layout={layout} labels={labels(t("videos"))}
            videos={videos.flatMap((v): ViewVideo[] => {
              const cover = v.coverUrl ? fileUrl(v.coverUrl) : null;
              const base = { id: v.id, title: v.title, day: day(v.takenOn) };
              // T26.5: Facebook's own player (no thumbnail from Facebook: our cover or a plain card)
              if (v.provider === "facebook" && v.fbUrl) return [{ ...base, thumb: cover, embed: facebookEmbed({ url: v.fbUrl }), vertical: v.vertical, link: v.fbUrl }];
              if (v.youtubeId) return [{ ...base, thumb: cover ?? youtubeThumb(v.youtubeId), embed: youtubeEmbed(v.youtubeId), vertical: false, link: null }];
              return [];
            })} />
        </section>
      )}
    </>
  );
}
