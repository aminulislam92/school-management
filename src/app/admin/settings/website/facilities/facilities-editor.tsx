"use client";

// The facilities on /admin/settings/website/facilities: a card per facility (picture, name, a few
// lines, up/down, remove) and an "add" card; the picture goes up through /api/files/upload.
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ImageUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LibraryPicker } from "@/components/files/library-picker";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { moveFacilityAction, removeFacilityAction, saveFacilityAction, type FacilityFormState } from "@/server/school/facilities-actions";

type Row = { id: number; name: string; description: string; image: string | null };
const MAX_MB = 5;
const IDEAS = ["খেলার মাঠ", "বিজ্ঞানাগার", "কম্পিউটার ল্যাব", "লাইব্রেরি", "মাল্টিমিডিয়া ক্লাসরুম", "নামাজের ঘর", "ক্যান্টিন", "স্কাউট ও বিএনসিসি", "বিশুদ্ধ পানি", "সিসি ক্যামেরা"];

export function FacilitiesEditor({ rows, max }: { rows: Row[]; max: number }) {
  const t = useTranslations("websiteSettings.facilities");
  return (
    <div className="max-w-4xl space-y-6">
      <datalist id="facility-ideas">{IDEAS.map((x) => <option key={x} value={x} />)}</datalist>
      {rows.length === 0 && <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("empty")}</p>}
      <ol className="grid gap-4 sm:grid-cols-2">
        {rows.map((r, i) => <li key={r.id}><FacilityCard r={r} first={i === 0} last={i === rows.length - 1} /></li>)}
      </ol>
      {rows.length < max ? <AddFacility /> : <p className="text-sm text-muted-foreground">{t("full", { max })}</p>}
    </div>
  );
}

function Fields({ v, errors, idp }: { v: { name: string; description: string }; errors?: Record<string, string>; idp: string }) {
  const t = useTranslations("websiteSettings.facilities");
  const err = (k: string) => errors?.[k] && <p className="text-xs text-destructive" role="alert">{t(`errors.${errors[k]}`)}</p>;
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-name`}>{t("name")}</Label>
        <Input id={`${idp}-name`} name="name" defaultValue={v.name} maxLength={80} list="facility-ideas" placeholder={t("namePh")} aria-invalid={!!errors?.name} />
        {err("name")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-description`}>{t("description")}</Label>
        <Textarea id={`${idp}-description`} name="description" defaultValue={v.description} maxLength={600} rows={3} placeholder={t("descriptionPh")} />
        {err("description")}
      </div>
    </>
  );
}

function FacilityCard({ r, first, last }: { r: Row; first: boolean; last: boolean }) {
  const t = useTranslations("websiteSettings.facilities");
  const tu = useTranslations("schoolProfile.upload");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [state, action, pending] = useActionState(saveFacilityAction, { at: 0 } as FacilityFormState);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const v = state.values ? { name: state.values.name, description: state.values.description } : r;

  /** A new file, or (T18.7) the key of an earlier website picture picked from the library. */
  async function upload(f: File | string) {
    setPhotoError(null);
    if (typeof f !== "string" && f.size > MAX_MB * 1024 * 1024) return setPhotoError(tu("errors.tooBig", { mb: MAX_MB }));
    setBusy(true);
    try {
      const body = new FormData();
      body.set("kind", "siteFacility");
      body.set("facilityId", String(r.id));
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
    <Card id={`facility-${r.id}`} className="overflow-hidden pt-0">
      <div className="relative aspect-[4/3] bg-muted">
        {r.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- our own picture
          <img src={r.image} alt="" className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center text-sm text-muted-foreground">{t("noPicture")}</span>
        )}
        <input ref={file} id={`facility-file-${r.id}`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <div className="absolute bottom-2 right-2 flex gap-1">
          <LibraryPicker target="siteFacility" variant="secondary" disabled={busy} onPick={(k) => void upload(k)} className="shadow" />
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => file.current?.click()} className="shadow">
            <ImageUp className="size-4" />{busy ? tu("uploading") : r.image ? tu("change") : t("addPicture")}
          </Button>
        </div>
      </div>
      <CardContent className="space-y-3">
        {photoError && <p className="text-xs text-destructive" role="alert">{photoError}</p>}
        <form action={action} className="space-y-2.5" key={state.at} id={`facility-form-${r.id}`}>
          <input type="hidden" name="id" value={r.id} />
          <Fields v={v} errors={state.errors} idp={`f${r.id}`} />
        </form>
        <div className="flex items-center gap-1">
          <Button type="submit" form={`facility-form-${r.id}`} size="sm" disabled={pending}>{state.saved && !pending ? t("saved") : t("save")}</Button>
          <span className="ml-auto flex gap-0.5">
            <form action={moveFacilityAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="step" value="up" />
              <Button type="submit" variant="ghost" size="icon-sm" disabled={first} aria-label={t("up")} title={t("up")}><ArrowUp className="size-4" /></Button></form>
            <form action={moveFacilityAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="step" value="down" />
              <Button type="submit" variant="ghost" size="icon-sm" disabled={last} aria-label={t("down")} title={t("down")}><ArrowDown className="size-4" /></Button></form>
            <form action={removeFacilityAction} onSubmit={(e) => { if (!window.confirm(t("removeAsk", { name: r.name }))) e.preventDefault(); }}>
              <input type="hidden" name="id" value={r.id} />
              <Button type="submit" variant="ghost" size="icon-sm" className="text-destructive" aria-label={t("remove")} title={t("remove")}><Trash2 className="size-4" /></Button>
            </form>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function AddFacility() {
  const t = useTranslations("websiteSettings.facilities");
  const [state, action, pending] = useActionState(saveFacilityAction, { at: 0 } as FacilityFormState);
  const v = state.values ? { name: state.values.name, description: state.values.description } : { name: "", description: "" };
  return (
    <Card id="facility-add">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Plus className="size-4" />{t("add")}</CardTitle></CardHeader>
      <CardContent>
        <form action={action} className="space-y-3" key={state.at}>
          <Fields v={v} errors={state.errors} idp="new" />
          <Button type="submit" disabled={pending}>{pending ? t("adding") : t("addButton")}</Button>
          {state.errors?.form && <p className="text-sm text-destructive" role="alert">{t(`errors.${state.errors.form}`)}</p>}
          <p className="text-xs text-muted-foreground">{t("addHint")}</p>
        </form>
      </CardContent>
    </Card>
  );
}
