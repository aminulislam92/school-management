"use client";

// The home page slider's pictures on /admin/settings/website: up to 9 (MAX_SLIDES), each with an optional
// caption, moved up and down, removed. Several files can be picked at once; they go up one by one
// through /api/files/upload (kind siteSlide), each cut to 5:2 on the server.
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LibraryPicker } from "@/components/files/library-picker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { moveSlideAction, removeSlideAction, saveSlideCaptionAction } from "@/server/school/website-actions";

const MAX_MB = 5;
export type SlideRow = { id: number; url: string; caption: string };

export function SlidesManager({ slides, max }: { slides: SlideRow[]; max: number }) {
  const t = useTranslations("websiteSettings.slides");
  const tu = useTranslations("schoolProfile.upload");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ done: number; of: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const room = max - slides.length;

  /** New files, or (T18.7) the key of an earlier website picture picked from the library. */
  async function upload(files: (File | string)[]) {
    setErrors([]);
    const take = files.slice(0, room);
    const errs: string[] = files.length > room ? [t("tooMany", { max })] : [];
    setBusy({ done: 0, of: take.length });
    for (const [i, file] of take.entries()) {
      const name = typeof file === "string" ? (file.split("/").pop() ?? file) : file.name;
      if (typeof file !== "string" && file.size > MAX_MB * 1024 * 1024) errs.push(`${name}: ${tu("errors.tooBig", { mb: MAX_MB })}`);
      else {
        try {
          const body = new FormData();
          body.set("kind", "siteSlide");
          if (typeof file === "string") body.set("from", file);
          else body.set("file", file);
          const res = await fetch("/api/files/upload", { method: "POST", body });
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
          if (!data.ok) errs.push(`${name}: ${data.error === "tooMany" ? t("tooMany", { max }) : tu(`errors.${data.error ?? "failed"}`, { mb: MAX_MB })}`);
        } catch {
          errs.push(`${name}: ${tu("errors.failed", { mb: MAX_MB })}`);
        }
      }
      setBusy({ done: i + 1, of: take.length });
    }
    setBusy(null);
    setErrors(errs);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <Card id="slides">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("hint", { max })}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {slides.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t("empty")}</p>}
        <ol className="space-y-3">
          {slides.map((s, i) => (
            <li key={s.id} className="space-y-2 rounded-lg border p-2" id={`slide-${s.id}`}>
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- our own small, already-resized file */}
                <img src={s.url} alt={s.caption || t("picture", { n: i + 1 })} className="aspect-[5/2] w-full rounded object-cover" />
                <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 text-xs text-white">{i + 1}</span>
              </div>
              <Caption id={s.id} caption={s.caption} />
              <div className="flex items-center gap-1">
                <form action={moveSlideAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="step" value="up" />
                  <Button type="submit" variant="ghost" size="icon-sm" disabled={i === 0} aria-label={t("up")} title={t("up")}><ArrowUp className="size-4" /></Button>
                </form>
                <form action={moveSlideAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="step" value="down" />
                  <Button type="submit" variant="ghost" size="icon-sm" disabled={i === slides.length - 1} aria-label={t("down")} title={t("down")}><ArrowDown className="size-4" /></Button>
                </form>
                <form action={removeSlideAction} className="ml-auto">
                  <input type="hidden" name="id" value={s.id} />
                  <Button type="submit" variant="ghost" size="sm" className="text-destructive"><Trash2 className="size-4" />{tu("remove")}</Button>
                </form>
              </div>
            </li>
          ))}
        </ol>
        <input ref={input} id="siteSlide-file" type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only"
          onChange={(e) => { const files = [...(e.target.files ?? [])]; if (files.length) void upload(files); }} />
        <Button type="button" variant="outline" size="sm" disabled={!!busy || room <= 0} onClick={() => input.current?.click()}>
          <ImagePlus className="size-4" />
          {busy ? t("uploading", { done: busy.done, of: busy.of }) : room <= 0 ? t("full", { max }) : t("add")}
        </Button>
        <LibraryPicker target="siteSlide" disabled={!!busy || room <= 0} onPick={(k) => void upload([k])} className="ms-2" />
        {errors.length > 0 && (
          <ul id="siteSlide-error" role="alert" className="space-y-1 text-sm text-destructive">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        )}
        <p className="text-xs text-muted-foreground">{t("formats", { mb: MAX_MB })}</p>
      </CardContent>
    </Card>
  );
}

function Caption({ id, caption }: { id: number; caption: string }) {
  const t = useTranslations("websiteSettings.slides");
  const [state, action, pending] = useActionState(saveSlideCaptionAction, { at: 0 } as { saved?: boolean; at: number });
  return (
    <form action={action} className="flex gap-1.5">
      <input type="hidden" name="id" value={id} />
      <Input key={state.at ?? 0} name="caption" defaultValue={caption} maxLength={120} placeholder={t("captionPh")} aria-label={t("caption")} className="h-8 text-sm" />
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>{state.saved && !pending ? t("saved") : t("save")}</Button>
    </form>
  );
}
