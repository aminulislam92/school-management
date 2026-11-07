"use client";

// Choosing a CSV file for an import (subjects, class subjects …): pick it, drop it, or paste
// its text. The file is read here in the browser; the form sends only the text.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { FileUp } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { looksMisencoded } from "@/lib/csv";

export const CSV_MAX_BYTES = 300_000;

export function CsvPicker({ text, onText, placeholder }: { text: string; onText: (s: string) => void; placeholder: string }) {
  const t = useTranslations("csvImport");
  const [fileName, setFileName] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);

  async function choose(f: File | undefined) {
    setReadError(null);
    if (!f) return;
    if (f.size > CSV_MAX_BYTES) return setReadError("tooBig");
    const s = await f.text();
    if (looksMisencoded(s)) return setReadError("encoding");
    setFileName(f.name);
    onText(s);
  }

  return (
    <>
      <div className="space-y-2">
        <Label
          htmlFor="csv-file"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            choose(e.dataTransfer.files[0]);
          }}
          className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center hover:bg-muted/50"
        >
          <FileUp className="size-6 text-muted-foreground" />
          <span className="font-medium">{fileName ?? t("choose")}</span>
          <span className="text-xs font-normal text-muted-foreground">{t("chooseHint")}</span>
        </Label>
        <input id="csv-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
        {readError && <p role="alert" className="text-sm text-destructive" id="read-error">{t(`errors.${readError}`)}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="csv">{t("orPaste")}</Label>
        <Textarea id="csv" name="csv" rows={6} value={text} onChange={(e) => onText(e.target.value)} placeholder={placeholder} className="font-mono text-xs" spellCheck={false} />
      </div>
    </>
  );
}
