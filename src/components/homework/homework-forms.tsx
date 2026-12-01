"use client";

// Homework (T15.7): the form (new: choose the section and subject, unless it comes from a class
// plan; changing: title, details, due date), its file, and taking it back. Uncontrolled fields
// keyed by the save; what was typed comes back after a refused save.
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle2, FileText, FileUp, Save, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ChecksState, HomeworkFormState } from "@/server/lessons/homework-actions";
import { HOMEWORK_DETAILS_MAX, HOMEWORK_TITLE_MAX } from "@/server/services/homework";

type Saved = { title: string; details: string; dueDate: string };

export function HomeworkForm({ action, id, pairs, pair, fixed, lessonPlanId, saved, minDate }: {
  action: (p: HomeworkFormState, f: FormData) => Promise<HomeworkFormState>;
  id?: number;
  pairs?: { value: string; label: string }[]; // a new one without a plan: which section and subject
  pair?: string; // the one chosen first ("sectionId:subjectId")
  fixed?: { sectionId: number; subjectId: number };
  lessonPlanId?: number | null;
  saved: Saved;
  minDate?: string;
}) {
  const t = useTranslations("homework");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ? { title: state.values.title ?? "", details: state.values.details ?? "", dueDate: state.values.dueDate ?? "", pair: state.values.pair ?? "" } : { ...saved, pair: pair ?? pairs?.[0]?.value ?? "" };
  const k = state.at ?? 0;
  return (
    <form action={formAction} className="space-y-4" id="homework-form" noValidate>
      {id ? <input type="hidden" name="id" value={id} /> : null}
      {fixed && (
        <>
          <input type="hidden" name="sectionId" value={fixed.sectionId} />
          <input type="hidden" name="subjectId" value={fixed.subjectId} />
        </>
      )}
      {lessonPlanId ? <input type="hidden" name="lessonPlanId" value={lessonPlanId} /> : null}
      {pairs && (
        <div className="space-y-1.5">
          <Label htmlFor="hw-pair">{t("pair")}</Label>
          <select key={`p-${k}`} id="hw-pair" name="pair" defaultValue={v.pair} className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" aria-invalid={state.error === "sectionId" || state.error === "subjectId" || state.error === "notYours"}>
            {pairs.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="hw-title">{t("fields.title")}</Label>
        <Input key={`t-${k}`} id="hw-title" name="title" defaultValue={v.title} maxLength={HOMEWORK_TITLE_MAX} placeholder={t("hints.title")} aria-invalid={state.error === "title"} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="hw-details">{t("fields.details")}</Label>
        <Textarea key={`d-${k}`} id="hw-details" name="details" rows={4} defaultValue={v.details} maxLength={HOMEWORK_DETAILS_MAX} placeholder={t("hints.details")} aria-invalid={state.error === "details"} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="hw-due">{t("fields.dueDate")}</Label>
        <Input key={`u-${k}`} id="hw-due" name="dueDate" type="date" defaultValue={v.dueDate} min={minDate} className="w-48" aria-invalid={state.error === "dueDate"} />
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.done && <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="homework-saved"><CheckCircle2 className="size-4" />{t("saved")}</p>}
      <Button type="submit" disabled={pending} id="homework-save">
        <Save className="size-4" />
        {id ? t("save") : t("give")}
      </Button>
    </form>
  );
}

const MAX_MB = 5;

/** The homework's file: upload (or replace) through /api/files/upload, open it, take it off. */
export function HomeworkFile({ homeworkId, url, remove }: { homeworkId: number; url: string | null; remove: () => Promise<void> }) {
  const t = useTranslations("homework");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setError(null);
    if (file.size > MAX_MB * 1024 * 1024) return setError("tooBig");
    setBusy(true);
    try {
      const body = new FormData();
      body.set("kind", "homeworkFile");
      body.set("homeworkId", String(homeworkId));
      body.set("file", file);
      const res = await fetch("/api/files/upload", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!data.ok) return setError(data.error ?? "failed");
      router.refresh();
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-2" id="homework-file">
      {url ? (
        <a href={url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm font-medium underline" id="homework-file-link">
          <FileText className="size-4" />
          {t("openFile")}
        </a>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noFile")}</p>
      )}
      <input ref={input} id="homework-file-input" type="file" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()} id="homework-file-choose">
          <FileUp className="size-4" />
          {busy ? t("uploading") : url ? t("replaceFile") : t("addFile")}
        </Button>
        {url && (
          <form action={remove}>
            <Button type="submit" variant="ghost" size="sm" disabled={busy}><Trash2 className="size-4" />{t("removeFile")}</Button>
          </form>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("fileHint")}</p>
      {error && <p role="alert" className="text-sm text-destructive" id="homework-file-error">{t(`uploadErrors.${error}`)}</p>}
    </div>
  );
}

/** Take it back, after asking once. */
export function CancelHomework({ cancel }: { cancel: () => Promise<void> }) {
  const t = useTranslations("homework");
  const [sure, setSure] = useState(false);
  if (!sure) return <Button type="button" variant="ghost" size="sm" onClick={() => setSure(true)} id="homework-cancel"><XCircle className="size-4" />{t("cancel")}</Button>;
  return (
    <form action={cancel} className="flex flex-wrap items-center gap-2 text-sm">
      <span>{t("cancelSure")}</span>
      <Button type="submit" variant="destructive" size="sm" id="homework-cancel-yes">{t("cancelYes")}</Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setSure(false)}>{t("cancelNo")}</Button>
    </form>
  );
}

type RosterRow = { enrollmentId: number; roll: number; name: string; code: string; done: boolean | null };

/** Who handed it in (T15.8): a tick per student; "all" / "none" to start; the rest did not. */
export function HomeworkChecks({ action, roster }: { action: (p: ChecksState, f: FormData) => Promise<ChecksState>; roster: RosterRow[] }) {
  const t = useTranslations("homework.checks");
  const [state, formAction, pending] = useActionState(action, {});
  const [all, setAll] = useState<boolean | null>(null); // a quick start for every box (keyed below)
  const k = `${state.at ?? 0}-${all}`;
  return (
    <form action={formAction} className="space-y-3" id="homework-checks">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setAll(true)}>{t("all")}</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setAll(false)}>{t("none")}</Button>
      </div>
      <ul className="divide-y rounded-md border text-sm">
        {roster.map((r) => (
          <li key={`${r.enrollmentId}-${k}`}>
            <label className="flex items-center gap-3 px-3 py-2">
              <input type="checkbox" name="done" value={r.enrollmentId} defaultChecked={all ?? r.done === true} className="size-4" />
              <span className="w-10 tabular-nums text-muted-foreground">{r.roll}</span>
              <span className="flex-1">{r.name}</span>
              {r.done === false && all === null && <span className="text-xs text-destructive">{t("notHanded")}</span>}
            </label>
          </li>
        ))}
      </ul>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      {state.done && <p role="status" id="homework-checks-saved" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved", { done: state.done.done, of: state.done.of })}</p>}
      <Button type="submit" size="sm" disabled={pending} id="homework-checks-save"><Save className="size-3.5" />{t("save")}</Button>
    </form>
  );
}
