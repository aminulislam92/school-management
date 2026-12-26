"use client";

// The pop-ups on /admin/settings/website/popups: a card per pop-up (status, picture, the words, the
// button, from/until, closing time, where it shows, on/off, order, preview, remove) and an "add"
// card. The picture goes up through /api/files/upload (kind sitePopup). The preview shows what the
// form says now, before saving.
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Eye, ImageOff, ImageUp, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LibraryPicker } from "@/components/files/library-picker";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SitePopup, type PopupView } from "@/components/site/site-popup";
import { AUTO_CLOSE_CHOICES, DEFAULT_AUTO_CLOSE, type PopupState } from "@/server/school/popup-rules";
import { movePopupAction, removePopupAction, removePopupImageAction, savePopupAction, togglePopupAction, type PopupFormState } from "@/server/school/popups-actions";

export type PopupCardRow = {
  id: number; title: string; body: string; linkLabel: string; linkUrl: string; startsAt: string; endsAt: string;
  autoCloseSec: number; everyPage: boolean; isActive: boolean; image: string | null; state: PopupState;
};
type Values = Omit<PopupCardRow, "id" | "image" | "state">;
const MAX_MB = 5;
const BLANK: Values = { title: "", body: "", linkLabel: "", linkUrl: "", startsAt: "", endsAt: "", autoCloseSec: DEFAULT_AUTO_CLOSE, everyPage: false, isActive: true };
const STATE_STYLE: Record<PopupState, string> = { on: "bg-emerald-600 text-white", scheduled: "bg-sky-600 text-white", ended: "bg-muted text-muted-foreground", off: "bg-muted text-muted-foreground" };

export function PopupsEditor({ rows, max }: { rows: PopupCardRow[]; max: number }) {
  const t = useTranslations("websiteSettings.popups");
  const [preview, setPreview] = useState<PopupView | null>(null);
  const showing = rows.filter((r) => r.state === "on" && (r.title || r.body || r.image)).length;
  return (
    <div className="max-w-4xl space-y-6">
      <datalist id="popup-links">{["/admission", "/notices", "/gallery", "/facilities", "/teachers"].map((x) => <option key={x} value={x} />)}</datalist>
      {rows.length === 0 && <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("empty")}</p>}
      {showing > 0 && <p className="text-sm text-muted-foreground" id="popup-now">{t("showingNow", { n: showing })}</p>}
      <ol className="space-y-4">
        {rows.map((r, i) => <li key={r.id}><PopupCard r={r} n={i + 1} first={i === 0} last={i === rows.length - 1} onPreview={setPreview} /></li>)}
      </ol>
      {rows.length < max ? <AddPopup onPreview={setPreview} /> : <p className="text-sm text-muted-foreground">{t("full", { max })}</p>}
      {preview && <SitePopup popup={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

/** The form's words now, as the visitor would see them. */
function viewOf(form: HTMLFormElement | null, image: string | null): PopupView | null {
  if (!form) return null;
  const f = new FormData(form);
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const title = s("title"), body = s("body");
  return { title: title || (image || body ? "" : "…"), body: body || null, image, linkLabel: s("linkLabel") || null, linkUrl: s("linkUrl") || null, autoCloseSec: Number(s("autoCloseSec")) || 0 };
}

function Fields({ v, errors, idp }: { v: Values; errors?: Record<string, string>; idp: string }) {
  const t = useTranslations("websiteSettings.popups");
  const err = (k: string) => errors?.[k] && <p className="text-xs text-destructive" role="alert">{t(`errors.${errors[k]}`)}</p>;
  const box = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`${idp}-title`}>{t("fields.title")}</Label>
        <Input id={`${idp}-title`} name="title" defaultValue={v.title} maxLength={100} placeholder={t("ph.title")} aria-invalid={!!errors?.title} />
        {err("title") || <p className="text-xs text-muted-foreground">{t("titleHint")}</p>}
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`${idp}-body`}>{t("fields.body")}</Label>
        <Textarea id={`${idp}-body`} name="body" defaultValue={v.body} maxLength={400} rows={3} placeholder={t("ph.body")} />
        {err("body")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-linkLabel`}>{t("fields.linkLabel")}</Label>
        <Input id={`${idp}-linkLabel`} name="linkLabel" defaultValue={v.linkLabel} maxLength={40} placeholder={t("ph.linkLabel")} />
        {err("linkLabel")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-linkUrl`}>{t("fields.linkUrl")}</Label>
        <Input id={`${idp}-linkUrl`} name="linkUrl" defaultValue={v.linkUrl} maxLength={300} list="popup-links" placeholder="/admission" aria-invalid={!!errors?.linkUrl} />
        {err("linkUrl")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-startsAt`}>{t("fields.startsAt")}</Label>
        <Input id={`${idp}-startsAt`} name="startsAt" type="datetime-local" defaultValue={v.startsAt} aria-invalid={!!errors?.startsAt} />
        {err("startsAt")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-endsAt`}>{t("fields.endsAt")}</Label>
        <Input id={`${idp}-endsAt`} name="endsAt" type="datetime-local" defaultValue={v.endsAt} aria-invalid={!!errors?.endsAt} />
        {err("endsAt")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-autoCloseSec`}>{t("fields.autoCloseSec")}</Label>
        <select id={`${idp}-autoCloseSec`} name="autoCloseSec" defaultValue={String(v.autoCloseSec)} className={box}>
          {AUTO_CLOSE_CHOICES.map((n) => <option key={n} value={n}>{n === 0 ? t("noAutoClose") : t("seconds", { n })}</option>)}
        </select>
        {err("autoCloseSec")}
      </div>
      <div className="flex flex-col justify-end gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="everyPage" defaultChecked={v.everyPage} className="size-4 accent-primary" />{t("fields.everyPage")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={v.isActive} className="size-4 accent-primary" />{t("fields.isActive")}</label>
      </div>
      {errors?.form && <p className="text-sm text-destructive sm:col-span-2" role="alert">{t(`errors.${errors.form}`)}</p>}
    </div>
  );
}

const valuesOf = (s: PopupFormState, fallback: Values): Values =>
  s.values
    ? { title: s.values.title, body: s.values.body, linkLabel: s.values.linkLabel, linkUrl: s.values.linkUrl, startsAt: s.values.startsAt, endsAt: s.values.endsAt, autoCloseSec: Number(s.values.autoCloseSec) || 0, everyPage: s.values.everyPage === "on", isActive: s.values.isActive === "on" }
    : fallback;

function PopupCard({ r, n, first, last, onPreview }: { r: PopupCardRow; n: number; first: boolean; last: boolean; onPreview: (p: PopupView | null) => void }) {
  const t = useTranslations("websiteSettings.popups");
  const tu = useTranslations("schoolProfile.upload");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(savePopupAction, { at: 0 } as PopupFormState);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const v = valuesOf(state, r);

  /** A new file, or (T18.7) the key of an earlier website picture picked from the library. */
  async function upload(f: File | string) {
    setPhotoError(null);
    if (typeof f !== "string" && f.size > MAX_MB * 1024 * 1024) return setPhotoError(tu("errors.tooBig", { mb: MAX_MB }));
    setBusy(true);
    try {
      const body = new FormData();
      body.set("kind", "sitePopup");
      body.set("popupId", String(r.id));
      if (typeof f === "string") body.set("from", f);
      else body.set("file", f);
      const data = (await (await fetch("/api/files/upload", { method: "POST", body })).json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!data.ok) setPhotoError(tu(`errors.${data.error ?? "failed"}`, { mb: MAX_MB }));
      else router.refresh();
    } catch {
      setPhotoError(tu("errors.failed", { mb: MAX_MB }));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  return (
    <Card id={`popup-${r.id}`} data-state={r.state}>
      <CardHeader className="flex flex-row flex-wrap items-center gap-2 space-y-0 pb-2">
        <span className="grid size-7 place-items-center rounded-full bg-muted text-xs font-semibold tabular-nums">{n}</span>
        <CardTitle className={`min-w-0 flex-1 truncate text-base ${r.title ? "" : "font-normal italic text-muted-foreground"}`}>{r.title || t("noTitle")}</CardTitle>
        <Badge className={STATE_STYLE[r.state]} data-badge={r.state}>{t(`states.${r.state}`)}</Badge>
        <form action={togglePopupAction}>
          <input type="hidden" name="id" value={r.id} />
          <input type="hidden" name="on" value={r.isActive ? "0" : "1"} />
          <Button type="submit" variant="outline" size="sm">{r.isActive ? t("turnOff") : t("turnOn")}</Button>
        </form>
      </CardHeader>
      {/* saved without a title and words: it waits for its picture (the website skips it until then) */}
      {!r.title && !r.body && !r.image && <p className="px-6 pb-2 text-sm text-amber-700" id={`popup-${r.id}-empty`}>{t("needsPicture")}</p>}
      <CardContent className="grid gap-4 md:grid-cols-[12rem_1fr]">
        <div className="space-y-2">
          <div className="grid aspect-square place-items-center overflow-hidden rounded-lg border bg-muted">
            {r.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- our own public picture
              <img src={r.image} alt="" className="size-full object-contain" />
            ) : (
              <span className="px-2 text-center text-xs text-muted-foreground">{t("noPicture")}</span>
            )}
          </div>
          <input ref={file} id={`popup-file-${r.id}`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
          <div className="flex flex-wrap gap-1">
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => file.current?.click()}><ImageUp className="size-4" />{busy ? tu("uploading") : r.image ? tu("change") : t("addPicture")}</Button>
            <LibraryPicker target="sitePopup" variant="secondary" disabled={busy} onPick={(k) => void upload(k)} />
            {r.image && (
              <form action={removePopupImageAction}><input type="hidden" name="id" value={r.id} />
                <Button type="submit" size="icon-sm" variant="ghost" aria-label={t("removePicture")} title={t("removePicture")}><ImageOff className="size-4" /></Button></form>
            )}
          </div>
          {photoError && <p className="text-xs text-destructive" role="alert">{photoError}</p>}
        </div>
        <div className="space-y-3">
          <form ref={form} action={action} key={state.at} id={`popup-form-${r.id}`}>
            <input type="hidden" name="id" value={r.id} />
            <Fields v={v} errors={state.errors} idp={`p${r.id}`} />
          </form>
          <div className="flex flex-wrap items-center gap-1">
            <Button type="submit" form={`popup-form-${r.id}`} size="sm" disabled={pending}>{state.saved && !pending ? t("saved") : t("save")}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => onPreview(viewOf(form.current, r.image))}><Eye className="size-4" />{t("preview")}</Button>
            <span className="ml-auto flex gap-0.5">
              <form action={movePopupAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="step" value="up" />
                <Button type="submit" variant="ghost" size="icon-sm" disabled={first} aria-label={t("up")} title={t("up")}><ArrowUp className="size-4" /></Button></form>
              <form action={movePopupAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="step" value="down" />
                <Button type="submit" variant="ghost" size="icon-sm" disabled={last} aria-label={t("down")} title={t("down")}><ArrowDown className="size-4" /></Button></form>
              <form action={removePopupAction} onSubmit={(e) => { if (!window.confirm(t("removeAsk", { title: r.title || t("noTitle") }))) e.preventDefault(); }}>
                <input type="hidden" name="id" value={r.id} />
                <Button type="submit" variant="ghost" size="icon-sm" className="text-destructive" aria-label={t("remove")} title={t("remove")}><Trash2 className="size-4" /></Button>
              </form>
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function AddPopup({ onPreview }: { onPreview: (p: PopupView | null) => void }) {
  const t = useTranslations("websiteSettings.popups");
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(savePopupAction, { at: 0 } as PopupFormState);
  return (
    <Card id="popup-add">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Plus className="size-4" />{t("add")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <form ref={form} action={action} key={state.at} id="popup-form-new">
          <Fields v={state.saved ? BLANK : valuesOf(state, BLANK)} errors={state.errors} idp="new" />
        </form>
        <div className="flex flex-wrap gap-1">
          <Button type="submit" form="popup-form-new" disabled={pending}>{pending ? t("adding") : t("addButton")}</Button>
          <Button type="button" variant="outline" onClick={() => onPreview(viewOf(form.current, null))}><Eye className="size-4" />{t("preview")}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("addHint")}</p>
      </CardContent>
    </Card>
  );
}
