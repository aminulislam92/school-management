"use client";

// T26.3: one gallery video on /admin/settings/website/gallery — its picture (YouTube's thumbnail, or
// the cover picture we keep; a Facebook video without one shows a plain card, as on the website),
// where it comes from (YouTube, Facebook, reel), and its cover: upload, pick an earlier website
// picture, take off. The cover goes up through /api/files/upload, kind siteVideo.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ImageOff, ImageUp, Trash2 } from "lucide-react";
import { FacebookCard } from "@/components/site/facebook-card";
import { LibraryPicker } from "@/components/files/library-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { removeVideoAction, removeVideoCoverAction } from "@/server/school/gallery-actions";

export type VideoRow = {
  id: number;
  provider: "youtube" | "facebook";
  /** The picture to show: our cover, else YouTube's thumbnail; null = the plain card. */
  thumb: string | null;
  hasCover: boolean;
  vertical: boolean;
  title: string;
  takenOn: string;
};
const MAX_MB = 5;

export function VideoCard({ v }: { v: VideoRow }) {
  const t = useTranslations("websiteSettings.gallery");
  const tu = useTranslations("schoolProfile.upload");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** A new file, or (T18.7) the key of an earlier website picture picked from the library. */
  async function upload(f: File | string) {
    setError(null);
    if (typeof f !== "string" && f.size > MAX_MB * 1024 * 1024) return setError(tu("errors.tooBig", { mb: MAX_MB }));
    setBusy(true);
    try {
      const body = new FormData();
      body.set("kind", "siteVideo");
      body.set("videoId", String(v.id));
      if (typeof f === "string") body.set("from", f);
      else body.set("file", f);
      const data = (await (await fetch("/api/files/upload", { method: "POST", body })).json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!data.ok) setError(tu(`errors.${data.error ?? "failed"}`, { mb: MAX_MB }));
      else router.refresh();
    } catch {
      setError(tu("errors.failed", { mb: MAX_MB }));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border bg-card" id={`video-${v.id}`} data-provider={v.provider}>
      <div className="relative aspect-video bg-muted">
        {v.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- YouTube's thumbnail or our public cover
          <img src={v.thumb} alt="" className={`size-full ${v.vertical ? "object-contain" : "object-cover"}`} />
        ) : (
          <FacebookCard title={v.title} />
        )}
        <div className="absolute left-2 top-2 flex gap-1">
          <Badge variant="secondary" className="bg-background/90">{t(`providers.${v.provider}`)}</Badge>
          {v.vertical && <Badge variant="secondary" className="bg-background/90">{t("reel")}</Badge>}
        </div>
      </div>
      <div className="flex items-start gap-2 p-3">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-medium">{v.title}</p>
          <p className="text-xs text-muted-foreground">{v.takenOn}</p>
        </div>
        <form action={removeVideoAction} onSubmit={(e) => { if (!window.confirm(t(v.provider === "facebook" ? "removeVideoAskFb" : "removeVideoAsk"))) e.preventDefault(); }}>
          <input type="hidden" name="id" value={v.id} />
          <Button type="submit" variant="ghost" size="icon-sm" className="text-destructive" aria-label={t("remove")} title={t("remove")}><Trash2 className="size-4" /></Button>
        </form>
      </div>
      <div className="mt-auto space-y-1 border-t px-3 py-2">
        <input ref={file} id={`video-cover-${v.id}`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => file.current?.click()}>
            <ImageUp className="size-4" />{busy ? tu("uploading") : v.hasCover ? t("changeCover") : t("addCover")}
          </Button>
          <LibraryPicker target="siteVideo" variant="secondary" disabled={busy} onPick={(k) => void upload(k)} />
          {v.hasCover && (
            <form action={removeVideoCoverAction}>
              <input type="hidden" name="id" value={v.id} />
              <Button type="submit" size="icon-sm" variant="ghost" aria-label={t("removeCover")} title={t("removeCover")}><ImageOff className="size-4" /></Button>
            </form>
          )}
        </div>
        {!v.hasCover && v.provider === "facebook" && <p className="text-xs text-muted-foreground">{t("coverHint")}</p>}
        {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
      </div>
    </div>
  );
}
