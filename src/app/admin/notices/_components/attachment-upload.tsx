"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FileText, FileUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const MAX_MB = 5;

/** The notice's PDF: upload (or replace) through /api/files/upload, open it, take it off. */
export function AttachmentUpload({ noticeId, url, remove }: { noticeId: number; url: string | null; remove: () => Promise<void> }) {
  const t = useTranslations("notices");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setError(null);
    if (file.size > MAX_MB * 1024 * 1024) return setError("tooBig");
    if (file.type && file.type !== "application/pdf") return setError("notPdf");
    setBusy(true);
    try {
      const body = new FormData();
      body.set("kind", "noticePdf");
      body.set("noticeId", String(noticeId));
      body.set("file", file);
      const res = await fetch("/api/files/upload", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!data.ok) return setError(data.error ?? "failed");
      router.refresh();
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-2" id="attachment">
      {url ? (
        <a href={url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm font-medium underline" id="attachment-link">
          <FileText className="size-4" />
          {t("openPdf")}
        </a>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noPdf")}</p>
      )}
      <input ref={input} id="attachment-file" type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()} id="attachment-choose">
          <FileUp className="size-4" />
          {busy ? t("uploading") : url ? t("replacePdf") : t("addPdf")}
        </Button>
        {url && (
          <form action={remove}>
            <Button type="submit" variant="ghost" size="sm" disabled={busy}><Trash2 className="size-4" />{t("removePdf")}</Button>
          </form>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("pdfHint")}</p>
      {error && <p role="alert" className="text-sm text-destructive" id="attachment-error">{t(`uploadErrors.${error}`)}</p>}
    </div>
  );
}
