"use client";

// A student's photo with "choose / change / remove".
// size "lg": a passport-size frame with buttons and hints (right after admission).
// size "md": the same frame with small buttons under it (profile page header).
// size "sm": a small picture in a list row; clicking it picks a new photo.
// Phone photos are often 4–10 MB: the browser shrinks them first, so the upload
// is quick on mobile data. The server still checks and cleans everything.
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, ImageUp, LoaderCircle, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { removeStaffPhotoAction } from "@/server/staff/staff-actions";
import { removeStudentPhotoAction } from "@/server/students/photo-actions";

const MAX_MB = 5; // what the server accepts
const MAX_PICK_MB = 30; // what we try to shrink in the browser

/** Re-draws a big photo at most 1200 px on the long side, as JPEG. Falls back to the original. */
async function shrink(file: File): Promise<Blob> {
  if (file.size <= 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff"; // transparent PNG → white, like the server does
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file; // an old browser or an odd file: let the server decide
  }
}

/** `owner: "staff"` uses the same component for a teacher's photo (`studentId` is then the staff id). */
export function StudentPhoto({
  studentId,
  name,
  url,
  size = "lg",
  owner = "student",
}: {
  studentId: number;
  name: string;
  url: string | null;
  size?: "lg" | "md" | "sm";
  owner?: "student" | "staff";
}) {
  const t = useTranslations("studentPhoto");
  const input = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState(url);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setError(null);
    if (file.size > MAX_PICK_MB * 1024 * 1024) return setError("tooBig");
    setBusy(true);
    try {
      const small = await shrink(file);
      if (small.size > MAX_MB * 1024 * 1024) return setError("tooBig");
      const body = new FormData();
      body.set("kind", owner === "staff" ? "staffPhoto" : "studentPhoto");
      body.set(owner === "staff" ? "staffId" : "studentId", String(studentId));
      body.set("file", small, "photo.jpg");
      const res = await fetch("/api/files/upload", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; url?: string };
      if (!data.ok || !data.url) return setError(data.error ?? "failed");
      setSrc(data.url);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setError(null);
    setBusy(true);
    try {
      const r = await (owner === "staff" ? removeStaffPhotoAction : removeStudentPhotoAction)(studentId);
      if (r.ok) setSrc(null);
      else setError("failed");
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  const fileInput = (
    <input
      ref={input}
      id={`photo-file-${studentId}`}
      type="file"
      accept="image/png,image/jpeg,image/webp"
      className="sr-only"
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void upload(file);
      }}
    />
  );
  const errorText = error && t(`errors.${error}`, { mb: MAX_MB });

  if (size === "sm") {
    return (
      <div className="relative">
        {fileInput}
        <button
          type="button"
          data-photo={studentId}
          disabled={busy}
          onClick={() => input.current?.click()}
          aria-label={src ? t("changeFor", { name }) : t("addFor", { name })}
          title={errorText || (src ? t("changeFor", { name }) : t("addFor", { name }))}
          className={cn(
            "group relative flex h-12 w-9 items-center justify-center overflow-hidden rounded border bg-muted text-muted-foreground",
            error && "border-destructive",
          )}
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- our own small, already-resized file
            <img src={src} alt={name} className="size-full object-cover" />
          ) : (
            <UserRound className="size-5" />
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <Camera className="size-4" />
          </span>
          {busy && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
              <LoaderCircle className="size-4 animate-spin" />
            </span>
          )}
        </button>
        {error && <span className="sr-only" role="alert">{errorText}</span>}
      </div>
    );
  }

  const frame = (
    <div className="flex h-40 w-30 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted text-muted-foreground">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- our own small, already-resized file
        <img id={`photo-${studentId}`} src={src} alt={name} className="size-full object-cover" />
      ) : (
        <UserRound className="size-12" />
      )}
    </div>
  );
  const errorLine = error && (
    <p id={`photo-error-${studentId}`} role="alert" className="text-sm text-destructive">
      {errorText}
    </p>
  );

  if (size === "md") {
    return (
      <div className="w-30 shrink-0 space-y-1">
        {frame}
        {fileInput}
        <div className="flex">
          <Button type="button" variant="ghost" size="sm" className="flex-1 px-1" disabled={busy} onClick={() => input.current?.click()} title={t("formats")}>
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <ImageUp className="size-4" />}
            {src ? t("change") : t("choose")}
          </Button>
          {src && (
            <Button type="button" variant="ghost" size="sm" className="px-1.5" disabled={busy} onClick={() => void remove()} aria-label={t("remove")} title={t("remove")}>
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
        {errorLine}
      </div>
    );
  }

  return (
    <div className="flex items-start gap-4">
      {frame}
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("title")}</p>
        <p className="text-xs text-muted-foreground">{t("hint")}</p>
        {fileInput}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <ImageUp className="size-4" />
            {busy ? t("uploading") : src ? t("change") : t("choose")}
          </Button>
          {src && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void remove()}>
              <Trash2 className="size-4" />
              {t("remove")}
            </Button>
          )}
        </div>
        {errorLine}
        <p className="text-xs text-muted-foreground">{t("formats")}</p>
      </div>
    </div>
  );
}
