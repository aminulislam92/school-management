"use client";

// The gallery on /admin/settings/website/gallery: add photos (several at once, one album and day
// for the batch; each goes up on its own through /api/files/upload, kind sitePhoto), edit or
// remove each; add and remove videos — YouTube or Facebook links (T26.3), each with an optional cover.
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ImagePlus, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LibraryPicker } from "@/components/files/library-picker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addVideoAction, removePhotoAction, savePhotoAction, type GalleryFormState } from "@/server/school/gallery-actions";
import { facebookVideo } from "@/server/school/gallery-schema";
import { VideoCard, type VideoRow } from "./video-card";

type PhotoRow = { id: number; thumb: string; caption: string; album: string; takenOn: string };
const MAX_MB = 5;

export function GalleryEditor({ photos, videos, albums, today, max }: { photos: PhotoRow[]; videos: VideoRow[]; albums: string[]; today: string; max: { photos: number; videos: number } }) {
  const t = useTranslations("websiteSettings.gallery");
  return (
    <div className="max-w-5xl space-y-8">
      <datalist id="gallery-albums">{albums.map((a) => <option key={a} value={a} />)}</datalist>
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{t("photos", { n: photos.length })}</h2>
        <AddPhotos today={today} room={max.photos - photos.length} max={max.photos} />
        {photos.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("noPhotos")}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="gallery-photos">{photos.map((p) => <li key={p.id}><PhotoCard p={p} /></li>)}</ul>
        )}
      </section>
      <section className="space-y-4" id="videos">
        <h2 className="text-lg font-semibold">{t("videos", { n: videos.length })}</h2>
        {videos.length < max.videos ? <AddVideo today={today} /> : <p className="text-sm text-muted-foreground">{t("videosFull", { max: max.videos })}</p>}
        {videos.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("noVideos")}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="gallery-videos">
            {videos.map((v) => <li key={v.id}><VideoCard v={v} /></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}

function AddPhotos({ today, room, max }: { today: string; room: number; max: number }) {
  const t = useTranslations("websiteSettings.gallery");
  const tu = useTranslations("schoolProfile.upload");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [album, setAlbum] = useState("");
  const [day, setDay] = useState(today);
  const [busy, setBusy] = useState<{ done: number; of: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  /** New files, or (T18.7) the key of an earlier website picture picked from the library. */
  async function upload(files: (File | string)[]) {
    setErrors([]);
    const take = files.slice(0, room);
    const errs: string[] = files.length > room ? [t("photosFull", { max })] : [];
    setBusy({ done: 0, of: take.length });
    for (const [i, f] of take.entries()) {
      const name = typeof f === "string" ? (f.split("/").pop() ?? f) : f.name;
      if (typeof f !== "string" && f.size > MAX_MB * 1024 * 1024) errs.push(`${name}: ${tu("errors.tooBig", { mb: MAX_MB })}`);
      else {
        try {
          const body = new FormData();
          body.set("kind", "sitePhoto");
          if (typeof f === "string") body.set("from", f);
          else body.set("file", f);
          body.set("album", album);
          body.set("takenOn", day);
          body.set("caption", "");
          const data = (await (await fetch("/api/files/upload", { method: "POST", body })).json().catch(() => ({}))) as { ok?: boolean; error?: string };
          if (!data.ok) errs.push(`${name}: ${data.error === "tooMany" ? t("photosFull", { max }) : tu(`errors.${data.error ?? "failed"}`, { mb: MAX_MB })}`);
        } catch {
          errs.push(`${name}: ${tu("errors.failed", { mb: MAX_MB })}`);
        }
      }
      setBusy({ done: i + 1, of: take.length });
    }
    setBusy(null);
    setErrors(errs);
    if (file.current) file.current.value = "";
    router.refresh();
  }

  return (
    <Card id="photos-add">
      <CardHeader>
        <CardTitle className="text-base">{t("addPhotos")}</CardTitle>
        <CardDescription>{t("addPhotosHint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="photos-album">{t("album")}</Label>
          <Input id="photos-album" value={album} onChange={(e) => setAlbum(e.target.value)} list="gallery-albums" maxLength={80} placeholder={t("albumPh")} className="w-64" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="photos-day">{t("day")}</Label>
          <Input id="photos-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} className="w-44" />
        </div>
        <input ref={file} id="photos-file" type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only"
          onChange={(e) => { const fs = [...(e.target.files ?? [])]; if (fs.length) void upload(fs); }} />
        <Button type="button" disabled={!!busy || room <= 0} onClick={() => file.current?.click()}>
          <ImagePlus className="size-4" />
          {busy ? t("uploading", { done: busy.done, of: busy.of }) : room <= 0 ? t("photosFull", { max }) : t("choosePhotos")}
        </Button>
        <LibraryPicker target="sitePhoto" size="default" disabled={!!busy || room <= 0} onPick={(k) => void upload([k])} />
        {errors.length > 0 && <ul role="alert" id="photos-error" className="w-full space-y-1 text-sm text-destructive">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      </CardContent>
    </Card>
  );
}

function PhotoCard({ p }: { p: PhotoRow }) {
  const t = useTranslations("websiteSettings.gallery");
  const [state, action, pending] = useActionState(savePhotoAction, { at: 0 } as GalleryFormState);
  return (
    <div className="overflow-hidden rounded-xl border bg-card" id={`photo-${p.id}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- our own thumbnail */}
      <img src={p.thumb} alt={p.caption} className="aspect-[4/3] w-full object-cover" />
      <form action={action} className="space-y-2 p-3" key={state.at} id={`photo-form-${p.id}`}>
        <input type="hidden" name="id" value={p.id} />
        <Input name="caption" defaultValue={p.caption} maxLength={150} placeholder={t("captionPh")} aria-label={t("caption")} className="h-8 text-sm" />
        <div className="flex gap-2">
          <Input name="album" defaultValue={p.album} list="gallery-albums" maxLength={80} placeholder={t("album")} aria-label={t("album")} className="h-8 text-sm" />
          <Input name="takenOn" type="date" defaultValue={p.takenOn} aria-label={t("day")} className="h-8 w-40 shrink-0 text-sm" />
        </div>
      </form>
      <div className="flex items-center gap-2 px-3 pb-3">
        <Button type="submit" form={`photo-form-${p.id}`} size="sm" variant="secondary" disabled={pending}>{state.saved && !pending ? t("saved") : t("save")}</Button>
        <form action={removePhotoAction} className="ml-auto" onSubmit={(e) => { if (!window.confirm(t("removePhotoAsk"))) e.preventDefault(); }}>
          <input type="hidden" name="id" value={p.id} />
          <Button type="submit" variant="ghost" size="sm" className="text-destructive"><Trash2 className="size-4" />{t("remove")}</Button>
        </form>
      </div>
    </div>
  );
}

function AddVideo({ today }: { today: string }) {
  const t = useTranslations("websiteSettings.gallery");
  const [state, action, pending] = useActionState(addVideoAction, { at: 0 } as GalleryFormState);
  return (
    <Card id="video-add">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Video className="size-4" />{t("addVideo")}</CardTitle>
        <CardDescription>{t("addVideoHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        {/* a fresh form after each answer: an added video empties it, a refused one keeps what was typed */}
        <VideoForm key={state.at} state={state} action={action} pending={pending} today={today} />
      </CardContent>
    </Card>
  );
}

function VideoForm({ state, action, pending, today }: { state: GalleryFormState; action: (f: FormData) => void; pending: boolean; today: string }) {
  const t = useTranslations("websiteSettings.gallery");
  const v = state.values ?? { link: "", title: "", takenOn: today, vertical: "" };
  // T26.3: what the link is, as it's typed — a Facebook link shows the "tall" tick (a reel ticks it)
  const [link, setLink] = useState(v.link);
  const fb = facebookVideo(link);
  const isFb = fb !== null;
  const err = (k: string) => state.errors?.[k] && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors[k]}`)}</p>;
  return (
        <form action={action} className="grid gap-3 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-start">
          <div className="space-y-1">
            <Label htmlFor="video-link">{t("link")}</Label>
            <Input id="video-link" name="link" defaultValue={v.link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="https://youtu.be/… · https://facebook.com/reel/…" aria-invalid={!!state.errors?.link} aria-describedby={isFb ? "video-fb-note" : undefined} />
            {err("link")}
            {isFb && fb !== "short" && (
              <label className="flex items-center gap-2 pt-1 text-sm" htmlFor="video-vertical">
                {/* key: a reel link ticks it (and locks it); another Facebook link leaves the choice */}
                <input id="video-vertical" key={fb.reel ? "reel" : "video"} type="checkbox" name="vertical" defaultChecked={fb.reel || v.vertical === "on"} disabled={fb.reel} className="size-4" />
                {fb.reel && <input type="hidden" name="vertical" value="on" />}
                {t("vertical")}
              </label>
            )}
            {isFb && <p className="text-xs text-muted-foreground" id="video-fb-note">{fb === "short" ? t("errors.fbShort") : t("fbPublic")}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="video-title">{t("videoTitle")}</Label>
            <Input id="video-title" name="title" defaultValue={v.title} maxLength={150} aria-invalid={!!state.errors?.title} />
            {err("title")}
          </div>
          <div className="space-y-1">
            <Label htmlFor="video-day">{t("day")}</Label>
            <Input id="video-day" name="takenOn" type="date" defaultValue={v.takenOn} />
            {err("takenOn")}
          </div>
          <Button type="submit" disabled={pending} className="sm:mt-6">{pending ? t("adding") : t("add")}</Button>
        </form>
  );
}
