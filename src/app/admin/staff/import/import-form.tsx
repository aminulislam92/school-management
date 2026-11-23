"use client";

// Staff from a CSV file: choose (or paste) it, check each line, add the new people. Logins made
// from the file come back once with their temporary passwords, to hand out (or save as a file).
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Download, KeyRound, ListChecks, Plus } from "lucide-react";
import { cn } from "cn";
import { CsvPicker } from "@/components/csv-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toCsv } from "@/lib/csv";
import { importStaffAction, type StaffImportState } from "@/server/staff/staff-actions";
import { STAFF_IMPORT_MAX_ROWS, STAFF_SAMPLE_CSV } from "@/server/staff/staff-import-schema";

const TONE = { new: "border-emerald-600/50 text-emerald-700 dark:text-emerald-400", exists: "text-muted-foreground", error: "border-destructive/50 text-destructive" } as const;

export function StaffImportForm() {
  const t = useTranslations("staffImport");
  const ts = useTranslations("subjectImport");
  const tr = useTranslations("roles");
  const te = useTranslations("staffErrors");
  const tpf = useTranslations("staffProfile.f");
  const tpe = useTranslations("staffProfile.errors");
  const format = useFormatter();
  const [state, action, pending] = useActionState<StaffImportState, FormData>(importStaffAction, {});
  const [text, setText] = useState("");
  const [checkedText, setCheckedText] = useState<string | null>(null);
  const lines = state.lines ?? [];
  const fresh = lines.filter((l) => l.status === "new").length;
  const current = checkedText === text && !state.error;
  const why = (e: string) => {
    const [key, a] = e.split(":");
    if (key === "dupPhone" || key === "dupEmail") return t(`errors.${key}`, { line: Number(a) });
    if (key === "profile") {
      // T11.6: "profile:dateOfBirth.tooYoung" — the column, and why (the profile form's words)
      const [field, code] = a.split(".");
      return t("errors.profile", { column: tpf.has(field) ? tpf(field) : field, problem: tpe.has(code) ? tpe(code) : code });
    }
    return t.has(`errors.${key}`) ? t(`errors.${key}`) : te.has(key) ? te(key, { name: "" }) : key;
  };
  const logins = state.logins ?? [];
  const loginsCsv = toCsv([[t("columns.nameEn"), t("columns.phone"), t("columns.email"), t("password")], ...logins.map((l) => [l.nameEn, l.phone, l.email ?? "", l.tempPassword])]);

  return (
    <div className="space-y-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          {t("step1")}{" "}
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(STAFF_SAMPLE_CSV)}`} download="staff-sample.csv" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4" id="sample-csv">
            <Download className="size-3.5" />{ts("sample")}
          </a>
        </li>
        <li>{t("step2")}</li>
        <li>{t("stepProfile")}</li>
        <li>{t("step3")}</li>
        <li>{t("step4", { max: STAFF_IMPORT_MAX_ROWS })}</li>
      </ol>

      <form action={(f) => { setCheckedText(text); action(f); }} className="space-y-4" id="staff-import">
        <CsvPicker text={text} onText={setText} placeholder={"name_en,name_bn,designation,phone,roles\nRahima Khatun,রহিমা খাতুন,সহকারী শিক্ষক,01711000001,শিক্ষক"} />
        {state.error && (
          <p role="alert" className="text-sm text-destructive" id="import-error">
            {t(`errors.${state.error}`, { max: STAFF_IMPORT_MAX_ROWS, missing: (state.missing ?? []).map((m) => t(`columns.${m}`)).join(", ") })}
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

      {state.saved && current && logins.length > 0 && (
        <section className="space-y-2 rounded-md border border-amber-500/50 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-50" id="import-logins" aria-labelledby="logins-title">
          <h2 id="logins-title" className="flex items-center gap-2 font-medium"><KeyRound className="size-4" />{t("loginsTitle", { n: logins.length })}</h2>
          <p className="text-sm">{t("loginsHint")}</p>
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(loginsCsv)}`} download="staff-logins.csv" className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4" id="logins-csv">
            <Download className="size-3.5" />{t("loginsCsv")}
          </a>
          <div className="overflow-x-auto rounded-md border bg-background text-foreground">
            <Table>
              <TableHeader>
                <TableRow><TableHead>{t("columns.nameEn")}</TableHead><TableHead>{t("loginWith")}</TableHead><TableHead>{t("columns.roles")}</TableHead><TableHead>{t("password")}</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {logins.map((l) => (
                  <TableRow key={l.line} data-login={l.phone}>
                    <TableCell>{l.nameEn}</TableCell>
                    <TableCell className="font-mono text-sm">{l.phone}{l.email && <span className="block text-xs text-muted-foreground">{l.email}</span>}</TableCell>
                    <TableCell className="text-sm">{l.roles.map((r) => tr(r)).join(", ")}</TableCell>
                    <TableCell className="font-mono">{l.tempPassword}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {current && lines.length > 0 && (
        <div className="space-y-2" id="import-preview">
          <p className="text-sm text-muted-foreground">{ts("summary", { fresh, exists: lines.filter((l) => l.status === "exists").length, errors: lines.filter((l) => l.status === "error").length })}</p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">{ts("line")}</TableHead>
                  <TableHead>{t("columns.nameEn")}</TableHead>
                  <TableHead>{t("columns.designation")}</TableHead>
                  <TableHead>{t("columns.phone")}</TableHead>
                  <TableHead>{t("columns.roles")}</TableHead>
                  <TableHead>{ts("result")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.line} data-line={l.line} data-status={l.status} className={cn(l.status === "exists" && "text-muted-foreground")}>
                    <TableCell className="tabular-nums">{format.number(l.line)}</TableCell>
                    <TableCell className="whitespace-normal">{l.nameBn && <span className="block font-medium">{l.nameBn}</span>}{l.nameEn || "—"}</TableCell>
                    <TableCell className="whitespace-normal text-sm">{l.designation || "—"}</TableCell>
                    <TableCell className="font-mono text-sm">{l.input?.phone ?? (l.phone || "—")}</TableCell>
                    <TableCell className="whitespace-normal text-sm">{l.loginRoles.length ? l.loginRoles.map((r) => tr(r)).join(", ") : <span className="text-muted-foreground">{t("noLogin")}</span>}</TableCell>
                    <TableCell className="whitespace-normal">
                      <Badge variant="outline" className={TONE[l.status]}>{ts(`status.${state.saved && l.status === "new" ? "added" : l.status}`)}</Badge>
                      {l.existing && <span className="mt-1 block text-xs">{t("existsAs", { name: l.existing })}</span>}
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
