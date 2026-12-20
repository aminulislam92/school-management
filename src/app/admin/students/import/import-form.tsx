"use client";

// Pick the session and the file → "Check the list" (nothing is saved): every row with what is
// wrong in which column. When every row is right → "Admit N students". The file stays chosen
// between the two steps (kept here, sent again: the server checks it again before saving).
import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Download, FileSpreadsheet, ListChecks, UserPlus } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { importStudentsAction, type ImportState } from "@/server/students/import-actions";
import { IMPORT_COLUMNS, type ImportKey } from "@/server/services/student-import";

const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function ImportForm({ sessions }: { sessions: { id: number; name: string; isCurrent: boolean }[] }) {
  const t = useTranslations("studentImport");
  const ta = useTranslations("admission.errors");
  const tw = useTranslations("admission.warnings");
  const [state, action, pending] = useActionState<ImportState, FormData>(importStudentsAction, {});
  const [file, setFile] = useState<File | null>(null);
  const [sessionId, setSessionId] = useState(String(sessions[0]?.id ?? ""));
  const [checkedFor, setCheckedFor] = useState<string | null>(null); // the file + session the shown check is for

  const key = file ? `${file.name}:${file.size}:${file.lastModified}:${sessionId}` : null;
  const send = (mode: "check" | "import") => {
    if (!file) return;
    const f = new FormData();
    f.set("file", file);
    f.set("sessionId", sessionId);
    f.set("mode", mode);
    setCheckedFor(key);
    startTransition(() => action(f));
  };

  // an error code ("rollTaken", "electiveCount:2", "rollTwice:7") → words
  const say = (code: string) => {
    const [name, arg] = code.split(":");
    const own = `errors.${name}`;
    if (t.has(own)) return t(own, { n: arg ?? "", line: arg ?? "" });
    if (ta.has(name)) return ta(name, { n: arg ?? "", code: arg ?? "" });
    return code;
  };
  const bn = useLocale() === "bn";
  const columnName = (k: ImportKey | null) => {
    const c = k ? IMPORT_COLUMNS.find((x) => x.key === k) : undefined;
    return c ? (bn ? c.bn : c.en) : t("wholeRow");
  };

  const fresh = state.stage === "checked" && checkedFor === key;
  const rows = fresh ? (state.rows ?? []) : [];
  const bad = rows.filter((r) => r.problems.length > 0);
  const allGood = fresh && rows.length > 0 && bad.length === 0 && !state.formProblem;

  if (state.stage === "done" && state.outcome) {
    const { created, failed } = state.outcome;
    return (
      <div className="space-y-4" id="import-done">
        <p className="flex items-center gap-2 rounded-md border border-emerald-600/30 bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="size-5" />
          {t("done", { n: created.length })}
        </p>
        {failed.length > 0 && (
          <div className="rounded-md border border-destructive/40 p-4 text-sm" id="import-failed">
            <p className="font-medium text-destructive">{t("failedTitle", { n: failed.length })}</p>
            <ul className="mt-2 space-y-1">
              {failed.map((f) => (
                <li key={f.line}>{t("lineName", { line: f.line, name: f.name })}: {say(f.code)}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex gap-2">
          <Link href="/admin/students" className={buttonVariants()}>{t("toList")}</Link>
          <Button type="button" variant="outline" onClick={() => location.reload()}>{t("another")}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-md border p-4 text-sm">
        <p className="font-medium">{t("step1")}</p>
        <p className="mt-1 text-muted-foreground">{t("step1Hint")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/api/templates/students?format=xlsx" className={buttonVariants({ variant: "outline", size: "sm" })} id="template-xlsx">
            <Download className="size-4" />
            {t("templateXlsx")}
          </a>
          <a href="/api/templates/students?format=csv" className={buttonVariants({ variant: "outline", size: "sm" })} id="template-csv">
            <Download className="size-4" />
            {t("templateCsv")}
          </a>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
        <div className="space-y-2">
          <Label htmlFor="imp-session">{t("session")}</Label>
          <select id="imp-session" value={sessionId} onChange={(e) => setSessionId(e.target.value)} className={selectClass}>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? ` (${t("current")})` : ""}</option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="imp-file">{t("file")}</Label>
          <input
            id="imp-file"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={allGood ? "outline" : "default"} disabled={!file || pending} onClick={() => send("check")} id="import-check">
          <ListChecks className="size-4" />
          {pending ? t("working") : t("check")}
        </Button>
        {allGood && (
          <Button type="button" disabled={pending} onClick={() => send("import")} id="import-run">
            <UserPlus className="size-4" />
            {pending ? t("working") : t("run", { n: rows.length })}
          </Button>
        )}
      </div>

      {state.error && checkedFor === key && (
        <p role="alert" id="import-error" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {t(`fileErrors.${state.error}`, { missing: (state.missing ?? []).join(", ") })}
        </p>
      )}

      {fresh && (
        <div className="space-y-3" id="import-check-result">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <FileSpreadsheet className="size-4" />
            {t("summary", { all: rows.length, ok: rows.length - bad.length, bad: bad.length })}
          </p>
          {state.formProblem && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive" id="import-form-problem">{say(state.formProblem)}</p>}
          {rows.some((r) => r.warnings.length > 0) && (
            <div className="rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="import-warnings">
              <p className="font-medium">{t("warningsTitle")}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {rows.filter((r) => r.warnings.length > 0).map((r) => (
                  <li key={r.line}>
                    {t("lineName", { line: r.line, name: r.name })}: {r.warnings.map((w) => tw(w)).join(" ")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {allGood && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" id="import-all-good">{t("allGood", { n: rows.length })}</p>}
          {bad.length > 0 && (
            <>
              <p className="text-sm text-muted-foreground">{t("fixHint")}</p>
              <div className="overflow-x-auto rounded-md border">
                <Table id="import-problems">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">{t("line")}</TableHead>
                      <TableHead>{t("student")}</TableHead>
                      <TableHead>{t("problems")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bad.map((r) => (
                      <TableRow key={r.line} data-line={r.line}>
                        <TableCell className="tabular-nums">{r.line}</TableCell>
                        <TableCell>
                          <div className="font-medium">{r.name || "—"}</div>
                          <div className="text-xs text-muted-foreground">{r.place}</div>
                        </TableCell>
                        <TableCell>
                          <ul className="space-y-0.5 text-sm">
                            {r.problems.map((p, i) => (
                              <li key={i}>
                                <span className="font-medium">{columnName(p.column)}:</span> <span className="text-destructive">{say(p.code)}</span>
                              </li>
                            ))}
                          </ul>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
