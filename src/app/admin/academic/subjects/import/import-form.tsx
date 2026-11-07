"use client";

// Subjects from a CSV file: choose the file (or paste it), check what will happen line by line,
// then add the new ones in one go. The file is read here in the browser; only its text is sent.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Download, FileUp, ListChecks, Plus } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { looksMisencoded } from "@/lib/csv";
import { importSubjectsAction, type ImportState } from "@/server/academic/subject-actions";
import { IMPORT_MAX_ROWS, SAMPLE_CSV } from "@/server/academic/subject-import-schema";

const TONE = { new: "border-emerald-600/50 text-emerald-700 dark:text-emerald-400", exists: "text-muted-foreground", error: "border-destructive/50 text-destructive" } as const;

export function SubjectImportForm() {
  const t = useTranslations("subjectImport");
  const tp = useTranslations("subjectsPage");
  const format = useFormatter();
  const [state, action, pending] = useActionState<ImportState, FormData>(importSubjectsAction, {});
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  // a preview belongs to the text it was made from; editing the text asks for a new one
  const [checkedText, setCheckedText] = useState<string | null>(null);
  const lines = state.lines ?? [];
  const fresh = lines.filter((l) => l.status === "new").length;
  const current = checkedText === text && !state.error;

  async function choose(f: File | undefined) {
    setReadError(null);
    if (!f) return;
    if (f.size > 200_000) return setReadError("tooBig");
    const s = await f.text();
    if (looksMisencoded(s)) return setReadError("encoding");
    setFileName(f.name);
    setText(s);
  }

  const why = (e: string) => {
    const [key, code, line] = e.split(":");
    if (key === "dupInFile") return t("errors.dupInFile", { code, line: Number(line) });
    return t.has(`errors.${key}`) ? t(`errors.${key}`) : tp.has(`errors.${key}`) ? tp(`errors.${key}`, { codes: "" }) : key;
  };

  return (
    <div className="space-y-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          {t("step1")}{" "}
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE_CSV)}`} download="subjects-sample.csv" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4" id="sample-csv">
            <Download className="size-3.5" />{t("sample")}
          </a>
        </li>
        <li>{t("step2")}</li>
        <li>{t("step3", { max: IMPORT_MAX_ROWS })}</li>
      </ol>

      <form
        action={(f) => {
          setCheckedText(text);
          action(f);
        }}
        className="space-y-4"
        id="subject-import"
      >
        <div className="space-y-2">
          <Label htmlFor="csv-file" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }} className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center hover:bg-muted/50">
            <FileUp className="size-6 text-muted-foreground" />
            <span className="font-medium">{fileName ?? t("choose")}</span>
            <span className="text-xs font-normal text-muted-foreground">{t("chooseHint")}</span>
          </Label>
          <input id="csv-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
          {readError && <p role="alert" className="text-sm text-destructive" id="read-error">{t(`errors.${readError}`)}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="csv">{t("orPaste")}</Label>
          <Textarea id="csv" name="csv" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={"code,name_bn,name_en,paper2_code,religion\n109,গণিত,Mathematics,,"} className="font-mono text-xs" spellCheck={false} />
        </div>
        {state.error && (
          <p role="alert" className="text-sm text-destructive" id="import-error">
            {t(`errors.${state.error}`, { max: IMPORT_MAX_ROWS, missing: (state.missing ?? []).map((m) => t(`columns.${m}`)).join(", ") })}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" name="intent" value="preview" variant={current && lines.length ? "outline" : "default"} disabled={pending || !text.trim()} id="import-check">
            <ListChecks className="size-4" />{t("check")}
          </Button>
          {current && !state.saved && fresh > 0 && (
            <Button type="submit" name="intent" value="save" disabled={pending} id="import-save">
              <Plus className="size-4" />{t("save", { n: fresh })}
            </Button>
          )}
          {state.saved && current && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400" id="import-done">
              <CheckCircle2 className="size-4" />{t("added", { n: state.added ?? 0 })}
            </span>
          )}
        </div>
      </form>

      {current && lines.length > 0 && (
        <div className="space-y-2" id="import-preview">
          <p className="text-sm text-muted-foreground">
            {t("summary", { fresh, exists: lines.filter((l) => l.status === "exists").length, errors: lines.filter((l) => l.status === "error").length })}
          </p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">{t("line")}</TableHead>
                  <TableHead>{t("columns.code")}</TableHead>
                  <TableHead>{t("subject")}</TableHead>
                  <TableHead>{t("columns.religion")}</TableHead>
                  <TableHead>{t("result")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.line} data-line={l.line} data-status={l.status} className={cn(l.status === "exists" && "text-muted-foreground")}>
                    <TableCell className="tabular-nums">{format.number(l.line)}</TableCell>
                    <TableCell className="font-mono text-sm">{l.code2 ? `${l.code} + ${l.code2}` : l.code || "—"}</TableCell>
                    <TableCell className="whitespace-normal">
                      <span className="font-medium">{l.nameBn || "—"}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{l.nameEn}</span>
                      {l.code2 && <Badge variant="secondary" className="ml-2">{tp("twoPapers")}</Badge>}
                    </TableCell>
                    <TableCell className="text-sm">{l.input?.kind === "SINGLE" && l.input.religion ? tp(`religions.${l.input.religion}`) : l.religion}</TableCell>
                    <TableCell className="whitespace-normal">
                      <Badge variant="outline" className={TONE[l.status]}>{t(`status.${state.saved && l.status === "new" ? "added" : l.status}`)}</Badge>
                      {l.status === "exists" && <span className="ml-2 font-mono text-xs">{l.here.join(", ")}</span>}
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
