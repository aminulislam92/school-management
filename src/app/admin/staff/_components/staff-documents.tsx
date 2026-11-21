"use client";

// A staff member's papers (T11.3): the list (each opens through its signed, short-lived address)
// and a form to add one — a photo or scan, or a PDF, up to 5 MB, sent to /api/files/upload.
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FileText, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProfileState } from "@/server/staff/profile-actions";
import { STAFF_DOC_KINDS } from "@/server/staff/profile-schema";
import { selectClass } from "../../students/_components/student-fields";

export type DocRow = { id: number; kind: string; title: string; url: string | null; pdf: boolean; added: string; remove: () => Promise<ProfileState> };

const MAX_MB = 5;

export function StaffDocuments({ staffId, docs, full }: { staffId: number; docs: DocRow[]; full: boolean }) {
  const t = useTranslations("staffProfile.docs");
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setDone(false);
    const f = new FormData(e.currentTarget);
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) return setError("empty");
    if (file.size > MAX_MB * 1024 * 1024) return setError("tooBig");
    if (!f.get("docKind")) return setError("kind");
    f.set("kind", "staffDocument");
    f.set("staffId", String(staffId));
    setBusy(true);
    try {
      const res = await fetch("/api/files/upload", { method: "POST", body: f });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!data.ok) return setError(data.error ?? "failed");
      form.current?.reset();
      setDone(true);
      router.refresh();
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {docs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="divide-y rounded-md border" id="staff-docs">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3" data-doc={d.id}>
              <div className="flex items-center gap-2">
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <div>
                  {d.url ? (
                    <a href={d.url} target="_blank" rel="noopener" className="font-medium underline-offset-4 hover:underline">{d.title}</a>
                  ) : (
                    <span className="font-medium">{d.title}</span>
                  )}
                  <p className="text-xs text-muted-foreground">{t(`kinds.${d.kind}`)} · {d.pdf ? "PDF" : t("image")} · {d.added}</p>
                </div>
              </div>
              <Remove action={d.remove} />
            </li>
          ))}
        </ul>
      )}
      {full ? (
        <p className="text-sm text-muted-foreground">{t("full")}</p>
      ) : (
        <form ref={form} onSubmit={upload} className="space-y-3 rounded-md border p-3" id="doc-upload">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="doc-kind">{t("kind")}</Label>
              <select id="doc-kind" name="docKind" defaultValue="" className={selectClass}>
                <option value="">{t("pick")}</option>
                {STAFF_DOC_KINDS.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-title">{t("title")}</Label>
              <Input id="doc-title" name="title" maxLength={120} placeholder={t("titleHint")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-file">{t("file")}</Label>
              <Input id="doc-file" name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy} id="doc-upload-button"><Upload className="size-4" />{busy ? t("uploading") : t("upload")}</Button>
            <span className="text-xs text-muted-foreground">{t("hint", { mb: MAX_MB })}</span>
            {done && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("added")}</span>}
            {error && <span role="alert" className="text-sm text-destructive" data-error={error}>{t(`errors.${error}`)}</span>}
          </div>
        </form>
      )}
    </div>
  );
}

function Remove({ action }: { action: () => Promise<ProfileState> }) {
  const t = useTranslations("staffProfile");
  const [sure, setSure] = useState(false);
  const [, formAction, pending] = useActionState<ProfileState>(() => action(), {});
  return sure ? (
    <form action={formAction} className="flex items-center gap-1">
      <Button type="submit" size="sm" variant="destructive" disabled={pending}>{t("removeSure")}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setSure(false)}>{t("cancel")}</Button>
    </form>
  ) : (
    <Button type="button" size="sm" variant="ghost" onClick={() => setSure(true)} aria-label={t("remove")}><Trash2 className="size-4" /></Button>
  );
}
