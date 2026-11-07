"use client";

// Teachers from a CSV file: choose the file (or paste it), check what each line will do
// (fill an empty slot, replace someone, nothing, or why not), then save the good ones.
import { useActionState, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Download, ListChecks, Save } from "lucide-react";
import { cn } from "cn";
import { CsvPicker } from "@/components/csv-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { importTeachersAction, type TeacherImportState } from "@/server/academic/teacher-actions";
import { TEACHER_IMPORT_MAX_ROWS, TEACHER_SAMPLE_CSV } from "@/server/academic/teacher-import-schema";

const TONE = {
  new: "border-emerald-600/50 text-emerald-700 dark:text-emerald-400",
  change: "border-amber-500/60 text-amber-800 dark:text-amber-300",
  same: "text-muted-foreground",
  error: "border-destructive/50 text-destructive",
} as const;

export function TeacherImportForm() {
  const t = useTranslations("teacherImport");
  const ts = useTranslations("subjectImport");
  const tsec = useTranslations("sectionsPage");
  const format = useFormatter();
  const bn = useLocale() === "bn";
  const [state, action, pending] = useActionState<TeacherImportState, FormData>(importTeachersAction, {});
  const [text, setText] = useState("");
  const [checkedText, setCheckedText] = useState<string | null>(null);
  const lines = state.lines ?? [];
  const count = (s: string) => lines.filter((l) => l.status === s).length;
  const todo = count("new") + count("change");
  const current = checkedText === text && !state.error;
  const name = (x: { nameBn: string | null; nameEn: string } | null, raw: string) => (x ? (bn ? (x.nameBn ?? x.nameEn) : x.nameEn) : raw || "—");
  const why = (e: string) => {
    const [key, a] = e.split(":");
    if (key === "dupInFile") return t("errors.dupInFile", { line: Number(a) });
    return t.has(`errors.${key}`) ? t(`errors.${key}`) : key;
  };

  return (
    <div className="space-y-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          {t("step1")}{" "}
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEACHER_SAMPLE_CSV)}`} download="teachers-sample.csv" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4" id="sample-csv">
            <Download className="size-3.5" />{ts("sample")}
          </a>
        </li>
        <li>{t("step2")}</li>
        <li>{t("step3")}</li>
        <li>{t("step4", { max: TEACHER_IMPORT_MAX_ROWS })}</li>
      </ol>

      <form action={(f) => { setCheckedText(text); action(f); }} className="space-y-4" id="teacher-import">
        <CsvPicker text={text} onText={setText} placeholder={"class,section,subject_code,teacher\nষষ্ঠ শ্রেণি,ক,শ্রেণি শিক্ষক,01711000001\nষষ্ঠ শ্রেণি,ক,101,01711000001"} />
        {state.error && (
          <p role="alert" className="text-sm text-destructive" id="import-error">
            {t(`errors.${state.error}`, { max: TEACHER_IMPORT_MAX_ROWS, missing: (state.missing ?? []).map((m) => t(`columns.${m}`)).join(", ") })}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" name="intent" value="preview" variant={current && lines.length ? "outline" : "default"} disabled={pending || !text.trim()} id="import-check">
            <ListChecks className="size-4" />{ts("check")}
          </Button>
          {current && !state.saved && todo > 0 && (
            <Button type="submit" name="intent" value="save" disabled={pending} id="import-save"><Save className="size-4" />{t("save", { n: todo })}</Button>
          )}
          {state.saved && current && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="import-done"><CheckCircle2 className="size-4" />{t("saved", { n: state.count ?? 0 })}</span>
          )}
        </div>
      </form>

      {current && lines.length > 0 && (
        <div className="space-y-2" id="import-preview">
          <p className="text-sm text-muted-foreground">{t("summary", { fresh: count("new"), change: count("change"), same: count("same"), errors: count("error") })}</p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">{ts("line")}</TableHead>
                  <TableHead>{t("columns.class")}</TableHead>
                  <TableHead>{t("columns.section")}</TableHead>
                  <TableHead>{t("columns.subject")}</TableHead>
                  <TableHead>{t("columns.teacher")}</TableHead>
                  <TableHead>{ts("result")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.line} data-line={l.line} data-status={l.status} className={cn(l.status === "same" && "text-muted-foreground")}>
                    <TableCell className="tabular-nums">{format.number(l.line)}</TableCell>
                    <TableCell className="whitespace-normal">
                      {name(l.classLabel, l.className)}
                      {l.sessionName && <span className="block text-xs text-muted-foreground">{l.sessionName}</span>}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {l.sectionLabel ? l.sectionLabel.name : l.section || "—"}
                      {l.sectionLabel && <span className="block text-xs text-muted-foreground">{tsec(`shifts.${l.sectionLabel.shift}`)} · {tsec(`versions.${l.sectionLabel.version}`)}</span>}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {l.classTeacher ? <span className="font-medium">{t("classTeacher")}</span> : (
                        <>
                          <span className="font-mono text-xs">{l.subjectLabel?.code ?? l.code}</span>{" "}
                          {l.subjectLabel && <span className="font-medium">{bn ? l.subjectLabel.nameBn : l.subjectLabel.nameEn}</span>}
                        </>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {l.teacherLabel ? <>{name(l.teacherLabel, "")}<span className="block text-xs text-muted-foreground">{l.teacherLabel.designation}</span></> : l.teacher || "—"}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <Badge variant="outline" className={TONE[l.status]}>{t(`status.${state.saved && (l.status === "new" || l.status === "change") ? "done" : l.status}`)}</Badge>
                      {l.status === "change" && l.before && <span className="mt-1 block text-xs text-amber-800 dark:text-amber-300">{t("replaces", { name: name(l.before, "") })}</span>}
                      {l.warnings.map((w) => <span key={w} className="mt-1 block text-xs text-amber-800 dark:text-amber-300">{t(`warnings.${w}`)}</span>)}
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
