"use client";

// The library's books (T16.1): the book form (new: with its copies), more copies, one copy's row,
// and the CSV import (check, then save). Uncontrolled fields keyed by the save; selects stay
// uncontrolled; what was typed comes back after a refused save.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Download, ListChecks, Plus, Save } from "lucide-react";
import { cn } from "cn";
import { CsvPicker } from "@/components/csv-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { BookFormState, BookImportState, CopiesState, CopyState } from "@/server/library/book-actions";
import { BOOK_IMPORT_MAX_ROWS, BOOK_LANGUAGES, BOOK_SAMPLE_CSV, COPY_CONDITIONS, COPY_HAND_STATUSES, COPY_SOURCES, MAX_COPIES_AT_ONCE } from "@/server/library/book-schema";

const SELECT = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";

/** "taken:101, 102" → the message with the numbers; other keys as they are. */
function useErrorText() {
  const t = useTranslations("libraryBooks.errors");
  return (e: string) => {
    const cut = e.indexOf(":");
    const [key, rest] = cut < 0 ? [e, ""] : [e.slice(0, cut), e.slice(cut + 1)];
    if (key === "taken") return t("taken", { list: rest ?? "" });
    if (key === "dupAccession") {
      const [no, line] = (rest ?? "").split(":");
      return t("dupAccession", { no, line: Number(line) });
    }
    return t.has(key) ? t(key) : key;
  };
}

function CopyFields({ v, k, error }: { v: Record<string, string>; k: string | number; error?: string }) {
  const t = useTranslations("libraryBooks");
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="bk-count">{t("fields.count")}</Label>
        <Input key={`c-${k}`} id="bk-count" name="count" inputMode="numeric" defaultValue={v.count || "1"} className="w-28" aria-invalid={error === "count"} />
        <p className="text-xs text-muted-foreground">{t("hints.count", { max: MAX_COPIES_AT_ONCE })}</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bk-acc">{t("fields.accessions")}</Label>
        <Input key={`a-${k}`} id="bk-acc" name="accessions" defaultValue={v.accessions} placeholder={t("hints.accessionsPh")} aria-invalid={error === "accessions" || error === "repeat" || error?.startsWith("taken")} />
        <p className="text-xs text-muted-foreground">{t("hints.accessions")}</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bk-shelf">{t("fields.shelf")}</Label>
        <Input key={`s-${k}`} id="bk-shelf" name="shelf" defaultValue={v.shelf} maxLength={40} placeholder={t("hints.shelf")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bk-cond">{t("fields.condition")}</Label>
        <select key={`d-${k}`} id="bk-cond" name="condition" defaultValue={v.condition || "GOOD"} className={SELECT}>
          {COPY_CONDITIONS.map((c) => <option key={c} value={c}>{t(`conditions.${c}`)}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bk-src">{t("fields.source")}</Label>
        <select key={`r-${k}`} id="bk-src" name="source" defaultValue={v.source} className={SELECT}>
          <option value="">—</option>
          {COPY_SOURCES.map((c) => <option key={c} value={c}>{t(`sources.${c}`)}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bk-acq">{t("fields.acquiredOn")}</Label>
        <Input key={`q-${k}`} id="bk-acq" name="acquiredOn" type="date" defaultValue={v.acquiredOn} className="w-48" aria-invalid={error === "acquiredOn"} />
      </div>
    </div>
  );
}

export function BookForm({ action, id, saved }: { action: (p: BookFormState, f: FormData) => Promise<BookFormState>; id?: number; saved: Record<string, string> }) {
  const t = useTranslations("libraryBooks");
  const why = useErrorText();
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? saved;
  const k = state.at ?? 0;
  const text = (name: string, opts: { max?: number; wide?: boolean; ph?: string } = {}) => (
    <div className={cn("space-y-1.5", opts.wide && "md:col-span-2")}>
      <Label htmlFor={`bk-${name}`}>{t(`fields.${name}`)}</Label>
      <Input key={`${name}-${k}`} id={`bk-${name}`} name={name} defaultValue={v[name] ?? ""} maxLength={opts.max} placeholder={opts.ph} aria-invalid={state.error === name} />
    </div>
  );
  return (
    <form action={formAction} className="space-y-6" id="book-form" noValidate>
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        {text("title", { max: 300, wide: true })}
        {text("author", { max: 200 })}
        {text("publisher", { max: 200 })}
        {text("edition", { max: 40, ph: t("hints.edition") })}
        {text("year", { max: 4, ph: "2024" })}
        {text("isbn", { max: 20, ph: "978-984-…" })}
        <div className="space-y-1.5">
          <Label htmlFor="bk-language">{t("fields.language")}</Label>
          <select key={`l-${k}`} id="bk-language" name="language" defaultValue={v.language ?? ""} className={SELECT}>
            <option value="">—</option>
            {BOOK_LANGUAGES.map((x) => <option key={x} value={x}>{t(`languages.${x}`)}</option>)}
          </select>
        </div>
        {text("category", { max: 80, ph: t("hints.category") })}
        {text("price", { max: 12, ph: "250" })}
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="bk-notes">{t("fields.notes")}</Label>
          <Textarea key={`n-${k}`} id="bk-notes" name="notes" rows={2} maxLength={500} defaultValue={v.notes ?? ""} />
        </div>
        {id ? (
          <label key={`i-${k}`} className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" name="isActive" defaultChecked={v.isActive === "on"} className="size-4" />
            {t("fields.isActive")}
          </label>
        ) : null}
      </div>
      {!id && (
        <fieldset className="space-y-3 rounded-md border p-4">
          <legend className="px-1 text-sm font-medium">{t("copiesTitle")}</legend>
          <CopyFields v={v} k={k} error={state.error} />
        </fieldset>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive">{why(state.error)}</p>}
      {state.done && <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</p>}
      <Button type="submit" disabled={pending} id="book-save"><Save className="size-4" />{id ? t("save") : t("add")}</Button>
    </form>
  );
}

export function AddCopiesForm({ action }: { action: (p: CopiesState, f: FormData) => Promise<CopiesState> }) {
  const t = useTranslations("libraryBooks");
  const why = useErrorText();
  const [state, formAction, pending] = useActionState(action, {});
  const k = state.at ?? 0;
  return (
    <form action={formAction} className="space-y-4" id="copies-form">
      <CopyFields v={state.error ? (state.values ?? {}) : {}} k={k} error={state.error} />
      {state.error && <p role="alert" className="text-sm text-destructive">{why(state.error)}</p>}
      {state.added && <p role="status" id="copies-added" className="text-sm text-emerald-700 dark:text-emerald-400">{t("copiesAdded", { n: state.added.length, list: state.added.slice(0, 10).join(", ") + (state.added.length > 10 ? " …" : "") })}</p>}
      <Button type="submit" size="sm" disabled={pending}><Plus className="size-3.5" />{t("addCopies")}</Button>
    </form>
  );
}

/** One copy's row: shelf, condition, status (by hand), note. */
export function CopyRow({ action, copy }: { action: (p: CopyState, f: FormData) => Promise<CopyState>; copy: { accessionNo: string; shelf: string | null; condition: string; status: string; notes: string | null } }) {
  const t = useTranslations("libraryBooks");
  const why = useErrorText();
  const [state, formAction, pending] = useActionState(action, {});
  const k = state.at ?? 0;
  const onLoan = copy.status === "ON_LOAN";
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2 py-2 text-sm" data-copy={copy.accessionNo}>
      <span className="w-20 font-mono font-medium">{copy.accessionNo}</span>
      <Input key={`s-${k}`} name="shelf" defaultValue={copy.shelf ?? ""} maxLength={40} placeholder={t("fields.shelf")} className="h-8 w-28" aria-label={t("fields.shelf")} />
      <select key={`c-${k}`} name="condition" defaultValue={copy.condition} className="h-8 rounded-md border bg-transparent px-2 text-sm" aria-label={t("fields.condition")}>
        {COPY_CONDITIONS.map((c) => <option key={c} value={c}>{t(`conditions.${c}`)}</option>)}
      </select>
      {onLoan ? (
        <>
          <input type="hidden" name="status" value="AVAILABLE" />
          <Badge variant="secondary">{t("statuses.ON_LOAN")}</Badge>
        </>
      ) : (
        <select key={`t-${k}`} name="status" defaultValue={copy.status} className="h-8 rounded-md border bg-transparent px-2 text-sm" aria-label={t("fields.status")}>
          {COPY_HAND_STATUSES.map((c) => <option key={c} value={c}>{t(`statuses.${c}`)}</option>)}
        </select>
      )}
      <Input key={`n-${k}`} name="notes" defaultValue={copy.notes ?? ""} maxLength={300} placeholder={t("fields.notes")} className="h-8 min-w-32 flex-1" aria-label={t("fields.notes")} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}><Save className="size-3.5" /></Button>
      {state.done && <CheckCircle2 className="size-4 text-emerald-600" aria-label={t("saved")} />}
      {state.error && <span role="alert" className="w-full text-xs text-destructive">{why(state.error)}</span>}
    </form>
  );
}

const TONE = { new: "border-emerald-600/50 text-emerald-700 dark:text-emerald-400", more: "border-sky-600/50 text-sky-700 dark:text-sky-400", error: "border-destructive/50 text-destructive" } as const;

export function BookImportForm({ action }: { action: (p: BookImportState, f: FormData) => Promise<BookImportState> }) {
  const t = useTranslations("libraryBooks.import");
  const why = useErrorText();
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const [text, setText] = useState("");
  const [checkedText, setCheckedText] = useState<string | null>(null);
  const lines = state.lines ?? [];
  const good = lines.filter((l) => l.status !== "error").length;
  const current = checkedText === text && !state.error;
  return (
    <div className="space-y-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          {t("step1")}{" "}
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(BOOK_SAMPLE_CSV)}`} download="books-sample.csv" className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4" id="books-sample">
            <Download className="size-3.5" />{t("sample")}
          </a>
        </li>
        <li>{t("step2")}</li>
        <li>{t("step3", { max: BOOK_IMPORT_MAX_ROWS })}</li>
      </ol>
      <form action={(f) => { setCheckedText(text); formAction(f); }} className="space-y-4" id="books-import">
        <CsvPicker text={text} onText={setText} placeholder={"title,author,copies,accession,shelf\nপথের পাঁচালী,বিভূতিভূষণ,3,101-103,ক-১"} />
        {state.error && <p role="alert" className="text-sm text-destructive" id="import-error">{t(`errors.${state.error}`, { max: BOOK_IMPORT_MAX_ROWS })}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" name="intent" value="preview" variant={current && lines.length ? "outline" : "default"} disabled={pending || !text.trim()} id="import-check"><ListChecks className="size-4" />{t("check")}</Button>
          {current && !state.saved && good > 0 && <Button type="submit" name="intent" value="save" disabled={pending} id="import-save"><Plus className="size-4" />{t("save", { n: good })}</Button>}
          {state.saved && current && <span role="status" id="import-done" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("done", { books: state.books ?? 0, copies: state.copies ?? 0 })}</span>}
        </div>
      </form>
      {current && lines.length > 0 && (
        <div className="space-y-2" id="import-preview">
          <p className="text-sm text-muted-foreground">{t("summary", { fresh: lines.filter((l) => l.status === "new").length, more: lines.filter((l) => l.status === "more").length, errors: lines.filter((l) => l.status === "error").length })}</p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">{t("line")}</TableHead>
                  <TableHead>{t("book")}</TableHead>
                  <TableHead>{t("copies")}</TableHead>
                  <TableHead>{t("result")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.line} data-line={l.line} data-status={l.status}>
                    <TableCell className="tabular-nums">{format.number(l.line)}</TableCell>
                    <TableCell className="whitespace-normal"><span className="font-medium">{l.title || "—"}</span>{l.author && <span className="ml-2 text-xs text-muted-foreground">{l.author}</span>}</TableCell>
                    <TableCell className="text-sm">{l.copies ? `${format.number(l.copies.count)}${l.copies.accessions ? ` · ${l.accessions}` : ""}` : l.count || l.accessions || "—"}</TableCell>
                    <TableCell className="whitespace-normal">
                      <Badge variant="outline" className={TONE[l.status]}>{t(`status.${state.saved && l.status !== "error" ? "added" : l.status}`)}</Badge>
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
