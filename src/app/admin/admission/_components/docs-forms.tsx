"use client";

// The papers (T10.4): which ones each class of a circular asks for, and the office's ticks for
// the originals it has seen. Uncontrolled selects and checkboxes (React resets the form after an
// action; key={state.at} brings back the saved values from the page).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DocsState } from "@/server/admission/admission-docs-actions";
import { DOC_KINDS, type DocKind, type SeatDocs } from "@/server/admission/admission-docs-schema";

type Action = (prev: DocsState, f: FormData) => Promise<DocsState>;

export function SeatDocsForm({ action, seats }: { action: Action; seats: { id: number; name: string; docs: SeatDocs }[] }) {
  const t = useTranslations("admissionDocs");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" id="seat-docs-form">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-1.5 font-medium">{t("class")}</th>
              {DOC_KINDS.map((k) => <th key={k} className="px-2 py-1.5 font-medium">{t(`kinds.${k}`)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y" key={state.at ?? 0}>
            {seats.map((s) => (
              <tr key={s.id} data-seat-docs={s.id}>
                <td className="px-2 py-1.5">{s.name}</td>
                {DOC_KINDS.map((k) => (
                  <td key={k} className="px-2 py-1.5">
                    <select name={`doc_${s.id}_${k}`} defaultValue={s.docs[k] ?? "NONE"} className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm" aria-label={`${s.name} — ${t(`kinds.${k}`)}`}>
                      <option value="NONE">{t("need.NONE")}</option>
                      <option value="OPTIONAL">{t("need.OPTIONAL")}</option>
                      <option value="REQUIRED">{t("need.REQUIRED")}</option>
                    </select>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
        <span className="text-xs text-muted-foreground">{t("seatHint")}</span>
      </div>
      {state.done && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
    </form>
  );
}

export type DocRow = { kind: DocKind; need: "OPTIONAL" | "REQUIRED"; fileUrl: string | null; uploaded: string | null; seen: boolean; seenLine: string | null };

export function DocChecksForm({ action, rows }: { action: Action; rows: DocRow[] }) {
  const t = useTranslations("admissionDocs");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" id="doc-checks-form">
      <ul className="divide-y rounded-md border text-sm" key={state.at ?? 0}>
        {rows.map((r) => (
          <li key={r.kind} className="flex flex-wrap items-start justify-between gap-3 p-3" data-doc={r.kind}>
            <div className="min-w-0">
              <p className="font-medium">
                {t(`kinds.${r.kind}`)}
                {r.need === "REQUIRED" && <span className="ml-2 rounded bg-destructive/10 px-1.5 text-xs text-destructive">{t("need.REQUIRED")}</span>}
              </p>
              {r.fileUrl ? (
                <a href={r.fileUrl} target="_blank" rel="noopener" className="text-xs underline underline-offset-4" data-doc-file>{t("openUpload", { when: r.uploaded ?? "" })}</a>
              ) : (
                <p className="text-xs text-muted-foreground">{t("notUploaded")}</p>
              )}
              {r.seenLine && <p className="text-xs text-emerald-700 dark:text-emerald-400">{r.seenLine}</p>}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name={`seen_${r.kind}`} defaultChecked={r.seen} className="size-4 accent-primary" />
              {t("originalSeen")}
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>{pending ? t("saving") : t("saveChecks")}</Button>
        {state.done && <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</span>}
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
    </form>
  );
}
