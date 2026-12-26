"use client";

// The committee on /admin/settings/website/committee: the heading, a card per member (photo,
// name, post, phone + "show the number", qualification, occupation, both addresses + "show the
// addresses", up/down, remove) and an "add a member" card.
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ImageUp, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LibraryPicker } from "@/components/files/library-picker";
import { StaffPhotoPicker } from "@/components/files/staff-photo-picker";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  moveMemberAction, removeMemberAction, removeMemberPhotoAction, saveCommitteeTitleAction, saveMemberAction, type MemberFormState,
} from "@/server/school/committee-actions";

export type MemberRow = {
  id: number; name: string; post: string; phone: string; showPhone: boolean; photo: string | null;
  qualification: string; occupation: string; presentAddress: string; permanentAddress: string; showAddress: boolean;
};
type MemberValues = Omit<MemberRow, "id" | "photo">;
const EMPTY: MemberValues = { name: "", post: "", phone: "", showPhone: false, qualification: "", occupation: "", presentAddress: "", permanentAddress: "", showAddress: false };
/** A failed save's values back into the fields (React empties the form after an action). */
const fromState = (v: Record<string, string>): MemberValues => ({
  name: v.name, post: v.post, phone: v.phone, showPhone: v.showPhone === "on", qualification: v.qualification, occupation: v.occupation,
  presentAddress: v.presentAddress, permanentAddress: v.sameAddress === "on" ? v.presentAddress : v.permanentAddress, showAddress: v.showAddress === "on",
});
const MAX_MB = 5;

export function CommitteeEditor({ title, members, max, posts, occupations }: { title: string; members: MemberRow[]; max: number; posts: string[]; occupations: string[] }) {
  const t = useTranslations("websiteSettings.committee");
  const [titleState, titleAction, titlePending] = useActionState(saveCommitteeTitleAction, { at: 0 } as { saved?: boolean; at: number });
  return (
    <div className="max-w-4xl space-y-6">
      <datalist id="committee-posts">{posts.map((p) => <option key={p} value={p} />)}</datalist>
      <datalist id="committee-occupations">{occupations.map((p) => <option key={p} value={p} />)}</datalist>
      <form action={titleAction} className="flex flex-wrap items-end gap-2" id="committee-title-form">
        <div className="space-y-1.5">
          <Label htmlFor="committeeTitle">{t("heading")}</Label>
          <Input key={titleState.at} id="committeeTitle" name="committeeTitle" defaultValue={title} maxLength={60} placeholder={t("headingPh")} className="w-72" />
        </div>
        <Button type="submit" variant="secondary" disabled={titlePending}>{titleState.saved && !titlePending ? t("saved") : t("save")}</Button>
      </form>

      {members.length === 0 && <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("empty")}</p>}
      <ol className="grid gap-4 sm:grid-cols-2">
        {members.map((m, i) => (
          <li key={m.id}><MemberCard m={m} first={i === 0} last={i === members.length - 1} n={i + 1} /></li>
        ))}
      </ol>
      {members.length < max ? <AddMember /> : <p className="text-sm text-muted-foreground">{t("full", { max })}</p>}
    </div>
  );
}

function Fields({ v, errors, idp }: { v: MemberValues; errors?: Record<string, string>; idp: string }) {
  const t = useTranslations("websiteSettings.committee");
  // "same as present": tracked for showing the box, the checkbox itself stays uncontrolled
  const [same, setSame] = useState(!!v.presentAddress && v.presentAddress === v.permanentAddress);
  const err = (k: string) => errors?.[k] && <p className="text-xs text-destructive" role="alert">{t(`errors.${errors[k]}`)}</p>;
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-name`}>{t("name")}</Label>
        <Input id={`${idp}-name`} name="name" defaultValue={v.name} maxLength={100} aria-invalid={!!errors?.name} />
        {err("name")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-post`}>{t("post")}</Label>
        <Input id={`${idp}-post`} name="post" defaultValue={v.post} maxLength={80} list="committee-posts" placeholder={t("postPh")} aria-invalid={!!errors?.post} />
        {err("post")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idp}-phone`}>{t("phone")}</Label>
        <Input id={`${idp}-phone`} name="phone" defaultValue={v.phone} inputMode="tel" maxLength={20} placeholder="01XXXXXXXXX" aria-invalid={!!errors?.phone} />
        {err("phone")}
        <label className="flex items-center gap-2 pt-1 text-sm">
          <input type="checkbox" name="showPhone" defaultChecked={v.showPhone} className="size-4" />
          {t("showPhone")}
        </label>
      </div>
      {/* what the member's window on the website shows */}
      <div className="grid gap-2.5 sm:col-span-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${idp}-qualification`}>{t("qualification")}</Label>
          <Input id={`${idp}-qualification`} name="qualification" defaultValue={v.qualification} maxLength={120} placeholder={t("qualificationPh")} aria-invalid={!!errors?.qualification} />
          {err("qualification")}
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${idp}-occupation`}>{t("occupation")}</Label>
          <Input id={`${idp}-occupation`} name="occupation" defaultValue={v.occupation} maxLength={80} list="committee-occupations" placeholder={t("occupationPh")} aria-invalid={!!errors?.occupation} />
          {err("occupation")}
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor={`${idp}-presentAddress`}>{t("presentAddress")}</Label>
          <Textarea id={`${idp}-presentAddress`} name="presentAddress" defaultValue={v.presentAddress} maxLength={300} rows={2} aria-invalid={!!errors?.presentAddress} />
          {err("presentAddress")}
          <label className="flex items-center gap-2 pt-1 text-sm">
            <input type="checkbox" name="sameAddress" defaultChecked={same} onChange={(e) => setSame(e.target.checked)} className="size-4" />
            {t("sameAddress")}
          </label>
        </div>
        {!same && (
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor={`${idp}-permanentAddress`}>{t("permanentAddress")}</Label>
            <Textarea id={`${idp}-permanentAddress`} name="permanentAddress" defaultValue={v.permanentAddress} maxLength={300} rows={2} aria-invalid={!!errors?.permanentAddress} />
            {err("permanentAddress")}
          </div>
        )}
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="showAddress" defaultChecked={v.showAddress} className="mt-0.5 size-4" />
          <span>{t("showAddress")}<span className="block text-xs text-muted-foreground">{t("showAddressHint")}</span></span>
        </label>
      </div>
    </>
  );
}

function MemberCard({ m, first, last, n }: { m: MemberRow; first: boolean; last: boolean; n: number }) {
  const t = useTranslations("websiteSettings.committee");
  const tu = useTranslations("schoolProfile.upload");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [state, action, pending] = useActionState(saveMemberAction, { at: 0 } as MemberFormState);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const v = state.values ? fromState(state.values) : m;

  /** A new file, an earlier website picture's key (T18.7), or a staff member whose profile photo to copy (T18.11). */
  async function upload(f: File | string | { staff: number }) {
    setPhotoError(null);
    if (f instanceof File && f.size > MAX_MB * 1024 * 1024) return setPhotoError(tu("errors.tooBig", { mb: MAX_MB }));
    setBusy(true);
    try {
      const body = new FormData();
      body.set("kind", "siteMember");
      body.set("memberId", String(m.id));
      if (typeof f === "string") body.set("from", f);
      else if (f instanceof File) body.set("file", f);
      else body.set("fromStaff", String(f.staff));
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
    <Card id={`member-${m.id}`}>
      <CardContent className="space-y-3 pt-4">
        <div className="flex items-start gap-3">
          <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
            {m.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- our own small photo
              <img src={m.photo} alt="" className="size-full object-cover" />
            ) : (
              <span className="text-2xl text-muted-foreground" aria-hidden>{[...m.name][0]}</span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs text-muted-foreground">{t("number", { n })}</p>
            <input ref={file} id={`member-file-${m.id}`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
            <div className="flex flex-wrap gap-1">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => file.current?.click()}><ImageUp className="size-4" />{busy ? tu("uploading") : m.photo ? tu("change") : t("addPhoto")}</Button>
              <LibraryPicker target="siteMember" disabled={busy} onPick={(k) => void upload(k)} />
              <StaffPhotoPicker target="siteMember" disabled={busy} onPick={(id) => void upload({ staff: id })} />
              {m.photo && (
                <form action={removeMemberPhotoAction}><input type="hidden" name="id" value={m.id} /><Button type="submit" variant="ghost" size="sm">{tu("remove")}</Button></form>
              )}
            </div>
            {photoError && <p className="text-xs text-destructive" role="alert">{photoError}</p>}
          </div>
        </div>
        <form action={action} className="space-y-2.5" key={state.at} id={`member-form-${m.id}`}>
          <input type="hidden" name="id" value={m.id} />
          <Fields v={v} errors={state.errors} idp={`m${m.id}`} />
        </form>
        {/* up / down / remove: their own small forms (a button's name inside the edit form would clash with React's action field) */}
        <div className="flex items-center gap-1 pt-1">
          <Button type="submit" form={`member-form-${m.id}`} size="sm" disabled={pending}>{state.saved && !pending ? t("saved") : t("save")}</Button>
          <span className="ml-auto flex gap-0.5">
            <form action={moveMemberAction}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="step" value="up" />
              <Button type="submit" variant="ghost" size="icon-sm" disabled={first} aria-label={t("up")} title={t("up")}><ArrowUp className="size-4" /></Button></form>
            <form action={moveMemberAction}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="step" value="down" />
              <Button type="submit" variant="ghost" size="icon-sm" disabled={last} aria-label={t("down")} title={t("down")}><ArrowDown className="size-4" /></Button></form>
            <form action={removeMemberAction} onSubmit={(e) => { if (!window.confirm(t("removeAsk", { name: m.name }))) e.preventDefault(); }}>
              <input type="hidden" name="id" value={m.id} />
              <Button type="submit" variant="ghost" size="icon-sm" className="text-destructive" aria-label={t("remove")} title={t("remove")}><Trash2 className="size-4" /></Button>
            </form>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function AddMember() {
  const t = useTranslations("websiteSettings.committee");
  const [state, action, pending] = useActionState(saveMemberAction, { at: 0 } as MemberFormState);
  const v = state.values ? fromState(state.values) : EMPTY;
  return (
    <Card id="member-add">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><UserPlus className="size-4" />{t("add")}</CardTitle></CardHeader>
      <CardContent>
        <form action={action} className="grid gap-3 sm:grid-cols-3" key={state.at}>
          <Fields v={v} errors={state.errors} idp="new" />
          <div className="sm:col-span-3">
            <Button type="submit" disabled={pending}>{pending ? t("adding") : t("addButton")}</Button>
            {state.errors?.form && <p className="mt-2 text-sm text-destructive" role="alert">{t(`errors.${state.errors.form}`)}</p>}
            <p className="mt-2 text-xs text-muted-foreground">{t("addHint")}</p>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
