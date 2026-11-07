"use client";

// Class subjects from a CSV file: choose the file (or paste it), check what will happen line by
// line (which class, subject, group, type and marks it means here), then add the new ones.
import { useActionState, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Download, ListChecks, Plus } from "lucide-react";
import { cn } from "cn";
import { CsvPicker } from "@/components/csv-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { importClassSubjectsAction, type CsImportState } from "@/server/academic/class-subject-actions";
import { CS_IMPORT_MAX_ROWS, CS_SAMPLE_CSV } from "@/server/academic/class-subject-import-schema";

const TONE = { new: "border-emerald-600/50 text-emerald-700 dark:text-emerald-400", exists: "text-muted-foreground", error: "border-destructive/50 text-destructive" } as const;

export function ClassSubjectImportForm() {
  const t = useTranslations("classSubjectImport");
  const tc = useTranslations("classSubjects");
  const ts = useTranslations("subjectImport");
  const format = useFormatter();
  const bn = useLocale() === "bn";
  const [state, action, pending] = useActionState<CsImportState, FormData>(importClassSubjectsAction, {});
  const [text, setText] = useState("");
  const [checkedText, setCheckedText] = useState<string | null>(null); // the text the preview was made from
  const lines = state.lines ?? [];
  const fresh = lines.filter((l) => l.status === "new").length;
  const current = checkedText === text && !state.error;
  const name = (x: { nameBn: string; nameEn: string } | null, raw: string) => (x ? (bn ? x.nameBn : x.nameEn) : raw || "—");

  const why = (e: string) => {
    const [key, a] = e.split(":");
    if (key === "dupInFile") return t("errors.dupInFile", { line: Number(a) });
    if (a) return tc.has(`errors.${key}`) ? tc(`errors.${key}`, { part: tc(`parts.${a}`) }) : key;
    return t.has(`errors.${key}`) ? t(`errors.${key}`) : tc.has(`errors.${key}`) ? tc(`errors.${key}`) : key;
  };
  const marks = (s: NonNullable<(typeof lines)[number]["split"]>) =>
    (["written", "mcq", "practical"] as const)
      .filter((p) => s[`${p}Full`] > 0)
      .map((p) => `${tc(`parts.${p}`)} ${format.number(s[`${p}Full`])}/${format.number(s[`${p}Pass`])}`)
      .join(" · ");

  return (
    <div className="space-y-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          {t("step1")}{" "}
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(CS_SAMPLE_CSV)}`} download="class-subjects-sample.csv" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4" id="sample-csv">
            <Download className="size-3.5" />{ts("sample")}
          </a>
        </li>
        <li>{t("step2")}</li>
        <li>{t("step3")}</li>
        <li>{t("step4", { max: CS_IMPORT_MAX_ROWS })}</li>
      </ol>

      <form action={(f) => { setCheckedText(text); action(f); }} className="space-y-4" id="cs-import">
        <CsvPicker text={text} onText={setText} placeholder={"class,subject_code,group,type,written_full,written_pass,mcq_full,mcq_pass,practical_full,practical_pass\nষষ্ঠ শ্রেণি,109,,,70,,30,,,"} />
        {state.error && (
          <p role="alert" className="text-sm text-destructive" id="import-error">
            {t(`errors.${state.error}`, { max: CS_IMPORT_MAX_ROWS, missing: (state.missing ?? []).map((m) => t(`columns.${m}`)).join(", ") })}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" name="intent" value="preview" variant={current && lines.length ? "outline" : "default"} disabled={pending || !text.trim()} id="import-check">
            <ListChecks className="size-4" />{ts("check")}
          </Button>
          {current && !state.saved && fresh > 0 && (
            <Button type="submit" name="intent" value="save" disabled={pending} id="import-save"><Plus className="size-4" />{t("save", { n: fresh })}</Button>
          )}
          {state.saved && current && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="import-done"><CheckCircle2 className="size-4" />{t("added", { n: state.added ?? 0 })}</span>
          )}
        </div>
      </form>

      {current && lines.length > 0 && (
        <div className="space-y-2" id="import-preview">
          <p className="text-sm text-muted-foreground">
            {ts("summary", { fresh, exists: lines.filter((l) => l.status === "exists").length, errors: lines.filter((l) => l.status === "error").length })}
          </p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">{ts("line")}</TableHead>
                  <TableHead>{t("columns.class")}</TableHead>
                  <TableHead>{ts("subject")}</TableHead>
                  <TableHead>{t("columns.group")}</TableHead>
                  <TableHead>{t("columns.type")}</TableHead>
                  <TableHead>{t("marks")}</TableHead>
                  <TableHead>{ts("result")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.line} data-line={l.line} data-status={l.status} className={cn(l.status === "exists" && "text-muted-foreground")}>
                    <TableCell className="tabular-nums">{format.number(l.line)}</TableCell>
                    <TableCell className="whitespace-normal">{name(l.classLabel, l.className)}</TableCell>
                    <TableCell className="whitespace-normal">
                      <span className="font-mono text-xs">{l.subjectLabel?.code ?? l.code}</span>{" "}
                      {l.subjectLabel && <span className="font-medium">{bn ? l.subjectLabel.nameBn : l.subjectLabel.nameEn}</span>}
                    </TableCell>
                    <TableCell className="text-sm">{l.group ? name(l.groupLabel, l.group) : t("allGroups")}</TableCell>
                    <TableCell className="text-sm">{tc(`types.${l.type}`)}</TableCell>
                    <TableCell className="text-xs">{l.split ? marks(l.split) : "—"}</TableCell>
                    <TableCell className="whitespace-normal">
                      <Badge variant="outline" className={TONE[l.status]}>{ts(`status.${state.saved && l.status === "new" ? "added" : l.status}`)}</Badge>
                      {l.errors.length > 0 && <ul className="mt-1 space-y-0.5 text-xs text-destructive">{l.errors.map((e) => <li key={e}>{why(e)}</li>)}</ul>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
