"use client";

// A whole section's marks in one Excel file: pick the section, download, fill in, upload.
// "Check" shows what would change per subject and every problem (row, cell); "Save" sends the
// same file again — the server checks it again and saves only when it has no problems.
import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Download, FileUp, Save, Sheet } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { SectionUploadState } from "@/server/exams/marks-actions";

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function SectionExcel({
  examId, sections, action, bn,
}: {
  examId: number;
  sections: { id: number; label: string }[];
  action: (sectionId: number, prev: SectionUploadState, formData: FormData) => Promise<SectionUploadState>;
  bn: boolean;
}) {
  const t = useTranslations("marks.section");
  const tx = useTranslations("marks.excel");
  const tm = useTranslations("marks");
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? 0);
  const [file, setFile] = useState<File | null>(null);
  const [state, run, pending] = useActionState((prev: SectionUploadState, f: FormData) => action(Number(f.get("sectionId")), prev, f), {});
  const [sentFor, setSentFor] = useState<string | null>(null);
  const key = file ? `${sectionId}:${file.name}:${file.size}:${file.lastModified}` : null;
  const send = (mode: "check" | "save") => {
    if (!file) return;
    const f = new FormData();
    f.set("file", file);
    f.set("sectionId", String(sectionId));
    f.set("mode", mode);
    setSentFor(key);
    startTransition(() => run(f));
  };
  const fresh = sentFor === key ? state : {};
  const p = fresh.preview;

  return (
    <details className="rounded-md border p-3" id="section-excel">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium">
        <Sheet className="size-4" />
        {t("title")}
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-muted-foreground">{t("hint")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <select value={sectionId} onChange={(e) => setSectionId(Number(e.target.value))} className={selectClass} aria-label={t("section")} id="section-excel-section">
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <a href={`/api/templates/marks-section?exam=${examId}&section=${sectionId}`} className={buttonVariants({ variant: "outline", size: "sm" })} id="section-excel-template">
            <Download className="size-3.5" />
            {t("download")}
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            aria-label={tx("file")}
            id="section-excel-file"
            className="text-xs file:mr-2 file:rounded-md file:border-0 file:bg-muted file:px-2.5 file:py-1.5 file:text-xs file:font-medium"
          />
          <Button type="button" size="sm" variant="outline" disabled={!file || pending} onClick={() => send("check")} id="section-excel-check">
            <FileUp className="size-3.5" />
            {pending ? tx("reading") : tx("check")}
          </Button>
        </div>

        {fresh.saved && (
          <p role="status" id="section-excel-saved" className="flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved", { n: fresh.saved.n, subjects: fresh.saved.subjects })}
          </p>
        )}
        {fresh.error && <p role="alert" className="text-sm text-destructive">{fresh.error === "noFile" ? tx("errors.noFile") : tm(`errors.${fresh.error}`)}</p>}
        {p && !p.ok && !fresh.saved && (
          <p role="alert" id="section-excel-error" className="text-sm text-destructive">
            {p.error === "wrongSheet" ? t("wrongSheet") : tx(`errors.${p.error}`)}
          </p>
        )}
        {p && p.ok && !fresh.saved && (
          <div className="space-y-2" id="section-excel-preview">
            <ul className="grid gap-1 text-sm sm:grid-cols-2">
              {p.subjects.map((s) => (
                <li key={s.examSubjectId} className="flex justify-between gap-2 rounded-md bg-muted/50 px-2 py-1">
                  <span>{bn ? s.nameBn : s.nameEn} <span className="font-mono text-xs text-muted-foreground">{s.code}</span></span>
                  <span className="tabular-nums text-xs">{t("perSubject", { changes: s.changes, unchanged: s.unchanged })}</span>
                </li>
              ))}
            </ul>
            {p.problems.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-sm text-destructive" id="section-excel-problems">
                {p.problems.map((x, i) => (
                  <li key={i}>
                    {tx("where", { row: x.row, column: x.column ?? "none" })}{x.subject ? ` (${x.subject})` : ""}{" "}
                    {x.part ? tm(`rowErrors.${x.error}`, { part: tm(`parts.${x.part}`), full: x.full ?? 0 }) : x.error === "notSitting" ? t("notSitting") : tx(`problems.${x.error}`)}
                  </li>
                ))}
              </ul>
            )}
            {p.problems.length > 0 ? (
              <p className="text-sm text-muted-foreground">{tx("fixFirst")}</p>
            ) : p.changes.length > 0 ? (
              <Button type="button" size="sm" disabled={pending} onClick={() => send("save")} id="section-excel-save">
                <Save className="size-3.5" />
                {pending ? tm("saving") : t("save", { n: p.changes.length })}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">{tx("nothingNew")}</p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
