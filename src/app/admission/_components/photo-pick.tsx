"use client";

// The child's photo in the online application: picked from the phone's gallery or taken with
// its camera, cut to the passport shape (3:4) and made small here, in the browser, so a
// 4 MB phone photo goes up as ~60 KB on a village connection. It travels in the form as a
// JPEG data URL (hidden field `photo`, also kept in the draft); the server cleans it again.
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, ImageUp, UserRound } from "lucide-react";
import { passport } from "@/lib/photo-resize";

export function PhotoPick({ defaultValue, error }: { defaultValue: string | undefined; error: string | undefined }) {
  const t = useTranslations("apply");
  const [photo, setPhoto] = useState(defaultValue ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  async function take(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setProblem("photoType");
      return;
    }
    setBusy(true);
    const url = await passport(file);
    setBusy(false);
    if (!url) {
      setProblem("photoRead");
      return;
    }
    setProblem(null);
    setPhoto(url);
  }

  const shown = problem ?? (photo ? null : error);
  const button = "inline-flex h-10 items-center gap-1.5 px-3 text-sm font-semibold text-white";
  return (
    <div className="flex flex-wrap items-start gap-4 sm:col-span-2" data-photo>
      <div className={`grid h-40 w-30 shrink-0 place-items-center overflow-hidden border-2 border-dashed ${shown ? "border-[#B42318]" : "border-[#AEB7C0]"} bg-[#F7F8F9]`}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL made in this browser
          <img src={photo} alt={t("photoAlt")} className="size-full object-cover" id="photo-preview" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-sm text-[#56616D]"><UserRound className="size-10" />{t("noPhoto")}</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className={"text-sm font-medium text-[#2E3A46]"}>{t("fields.photo")}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => gallery.current?.click()} className={`${button} bg-[var(--site-main)] hover:bg-[var(--site-deep)]`} id="photo-pick">
            <ImageUp className="size-4" />{photo ? t("photoChange") : t("photoPick")}
          </button>
          <button type="button" disabled={busy} onClick={() => camera.current?.click()} className={`${button} bg-[#2E3A46] hover:bg-[#17212B]`}>
            <Camera className="size-4" />{t("photoCamera")}
          </button>
        </div>
        <p className="max-w-[48ch] border-l-4 border-[#E3A008] bg-[#FDF6E3] p-2 text-sm text-[#2E3A46]">{t("photoTip")}</p>
        {shown && <p className="text-sm text-[#B42318]" role="alert" data-error="photo">{t(`errors.${shown}`)}</p>}
      </div>
      <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} id="photo-file" />
      <input ref={camera} type="file" accept="image/*" capture="user" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      <input type="hidden" name="photo" value={photo} />
    </div>
  );
}
