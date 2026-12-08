// /gallery on a school's site — every photo (newest first; ?album= shows one album) and every
// YouTube video the school put on its website (src/server/school/gallery.ts).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { albumNames, listPhotos, listVideos } from "@/server/school/gallery";
import { GallerySections } from "../_site/gallery-sections";
import { SiteFrame } from "../_site/site-frame";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.nav");
  return siteMetadata({ title: t("gallery"), about: "gallery", path: "/gallery" });
}

export default function PublicGalleryPage({ searchParams }: { searchParams: Promise<{ album?: string }> }) {
  return (
    <Suspense fallback={null}>
      <Gallery searchParams={searchParams} />
    </Suspense>
  );
}

async function Gallery({ searchParams }: { searchParams: Promise<{ album?: string }> }) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const sdb = forSchool(school.id);
  const album = (await searchParams).album?.trim() || null;
  const [photos, videos, albums] = await Promise.all([listPhotos(sdb), listVideos(sdb), albumNames(sdb)]);
  if (!photos.length && !videos.length) notFound();
  const t = await getTranslations("site.gallery");
  const shown = album ? photos.filter((p) => p.album === album) : photos;
  const chip = "rounded-full border px-3 py-1 text-sm";
  return (
    <SiteFrame schoolId={school.id} id="gallery" active="gallery" wide>
      {albums.length > 0 && (
        <nav aria-label={t("albums")} className="mb-6 flex flex-wrap gap-2" id="gallery-albums">
          <Link href="/gallery" aria-current={!album ? "page" : undefined} className={`${chip} ${!album ? "border-[var(--site-main)] bg-[var(--site-main)] text-white" : "border-[#D5DBE1] hover:bg-[var(--site-tint)]"}`}>{t("allAlbums")}</Link>
          {albums.map((a) => (
            <Link key={a} href={`/gallery?album=${encodeURIComponent(a)}`} aria-current={album === a ? "page" : undefined}
              className={`${chip} ${album === a ? "border-[var(--site-main)] bg-[var(--site-main)] text-white" : "border-[#D5DBE1] hover:bg-[var(--site-tint)]"}`}>{a}</Link>
          ))}
        </nav>
      )}
      <GallerySections photos={shown} videos={album ? [] : videos} layout="grid" headingLevel="h1" />
    </SiteFrame>
  );
}
