"use client";

// Marks by Excel (US-7.2): download the sheet, fill it in, upload it. Step 1 only reads and
// checks the file and shows what would change; step 2 saves, through the same rules as the page.
// A file with problems can't be saved: fix it and upload again.
import { useActionState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Download, FileUp, Save } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MarksFormState, UploadState } from "@/server/exams/marks-actions";

export function ExcelImport({
  templateHref, previewAction, saveAction, bn,
}: {
  templateHref: string;
  previewAction: (prev: UploadState, formData: FormData) => Promise<UploadState>;
  saveAction: (prev: MarksFormState, formData: FormData) => Promise<MarksFormState>;
  bn: boolean;
}) {
  const t = useTranslations("marks.excel");
  const tm = useTranslations("marks");
  const format = useFormatter();
  const [up, upload, reading] = useActionState(previewAction, {});
  const [saved, save, saving] = useActionState(saveAction, {});
  const p = up.preview;
  // After saving, the preview of that file is spent: show it again only for a newer upload.
  const fresh = p && (saved.at === undefined || (up.at ?? 0) > saved.at);

  return (
    <details className="rounded-md border p-3" id="excel-box" open={p || saved.changed !== undefined ? true : undefined}>
      <summary className="cursor-pointer text-sm font-medium">{t("title")}</summary>
      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <a href={templateHref} className={buttonVariants({ variant: "outline", size: "sm" })} id="excel-template">
            <Download className="size-3.5" />
            {t("download")}
          </a>
          <span className="text-xs text-muted-foreground">{t("downloadHint")}</span>
        </div>
        <form action={upload} className="flex flex-wrap items-center gap-2" id="excel-upload">
          <Input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="h-8 max-w-xs text-xs" aria-label={t("file")} />
          <Button type="submit" size="sm" variant="outline" disabled={reading}>
            <FileUp className="size-3.5" />
            {reading ? t("reading") : t("check")}
          </Button>
        </form>

        {saved.changed !== undefined && !fresh && (
          <p role="status" id="excel-saved" className="flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {tm("saved", { n: saved.changed })}
          </p>
        )}
        {saved.error && <p role="alert" className="text-sm text-destructive">{tm(`errors.${saved.error}`)}</p>}

        {fresh && !p.ok && (
          <p role="alert" id="excel-error" className="text-sm text-destructive">
            {t(`errors.${p.error}`)}
          </p>
        )}
        {fresh && p.ok && (
          <div className="space-y-2" id="excel-preview">
            <p className="text-sm">
              {up.fileName && <span className="font-mono text-xs text-muted-foreground">{up.fileName} · </span>}
              {t("summary", { changes: p.changes.length, unchanged: p.unchanged, problems: p.problems.length })}
            </p>
            {p.problems.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-sm text-destructive" id="excel-problems">
                {p.problems.map((x, i) => (
                  <li key={i}>
                    {t("where", { row: x.row, column: x.column ?? "none" })}{" "}
                    {x.part ? tm(`rowErrors.${x.error}`, { part: tm(`parts.${x.part}`), full: x.full ?? 0 }) : t(`problems.${x.error}`)}
                  </li>
                ))}
              </ul>
            )}
            {p.changes.length > 0 && (
              <ul className="divide-y rounded-md border text-sm" id="excel-changes">
                {p.changes.map((c) => (
                  <li key={c.enrollmentId} className="flex flex-wrap gap-x-3 px-3 py-1.5">
                    <span className="w-10 tabular-nums text-muted-foreground">{format.number(c.roll)}</span>
                    <span className="font-medium">{bn ? c.nameBn : c.nameEn}</span>
                    <span className="ml-auto font-mono text-xs">
                      <span className="text-muted-foreground line-through">{c.before === "—" ? "" : c.before}</span> → {c.after === "absent" ? tm("absent") : c.after}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {p.problems.length > 0 ? (
              <p className="text-sm text-muted-foreground">{t("fixFirst")}</p>
            ) : p.changes.length > 0 ? (
              <form action={save} id="excel-save">
                <input type="hidden" name="ids" value={p.changes.map((c) => c.enrollmentId).join(",")} />
                {p.changes.flatMap((c) => [
                  ...(["written", "mcq", "practical"] as const).map((part) => <input key={`${c.enrollmentId}:${part}`} type="hidden" name={`${c.enrollmentId}:${part}`} value={c.raw[part] ?? ""} />),
                  c.raw.absent ? <input key={`${c.enrollmentId}:absent`} type="hidden" name={`${c.enrollmentId}:absent`} value="1" /> : null,
                ])}
                <Button type="submit" size="sm" disabled={saving}>
                  <Save className="size-3.5" />
                  {saving ? tm("saving") : t("save", { n: p.changes.length })}
                </Button>
              </form>
            ) : (
              <p className="text-sm text-muted-foreground">{t("nothingNew")}</p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
