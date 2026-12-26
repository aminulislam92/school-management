"use client";
// The file manager's newer buttons (T18.8–T18.10):
//   ReplaceButton — a new picture for a file: where it changes first, then the upload (/api/files/replace).
//   ShrinkButton  — make one or many pictures smaller: pick a level, see "1.8 MB → 240 KB" (and, for
//                   one picture, the result beside the original), then apply (shrinkFilesAction).
//   UnusedButton  — every unused file to the trash at once (or only those older than 30 days).
import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { ImageDown, Replace, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { shrinkFilesAction, shrinkPreviewAction, trashUnusedAction, type ShrinkPreviewState } from "@/server/files/rework-actions";

const MAX_MB = 5;

function Submit({ children, variant = "default", id, disabled }: { children: React.ReactNode; variant?: "default" | "destructive"; id?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <Button type="submit" size="sm" variant={variant} disabled={pending || disabled} id={id}>{children}</Button>;
}

/** "1.8 MB" / "240 KB" in the person's digits. */
function useSize() {
  const t = useTranslations("files");
  const format = useFormatter();
  return (b: number) => (b < 1024 * 1024 ? t("kb", { n: Math.max(1, Math.round(b / 1024)) }) : `${format.number(b / 1024 / 1024, { maximumFractionDigits: 1 })} MB`);
}

/** "Replace": shows where the picture changes, then takes the new one. */
export function ReplaceButton({ fileKey, name, uses, preview }: { fileKey: string; name: string; uses: string[]; preview: string | null }) {
  const t = useTranslations("files.replace");
  const tu = useTranslations("schoolProfile.upload");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  async function send(file: File) {
    setError(null);
    if (file.size > MAX_MB * 1024 * 1024) return setError(tu("errors.tooBig", { mb: MAX_MB }));
    setBusy(true);
    try {
      const body = new FormData();
      body.set("key", fileKey);
      body.set("file", file);
      const data = (await (await fetch("/api/files/replace", { method: "POST", body })).json().catch(() => ({}))) as { ok?: boolean; error?: string; places?: number };
      if (!data.ok) return setError(data.error === "notReplaceable" ? t("notReplaceable") : tu(`errors.${data.error ?? "failed"}`, { mb: MAX_MB }));
      // The page refreshes when the dialog closes: refreshing now would drop this row (its key changed)
      // and the dialog with it, before the person reads the result.
      setDone(data.places ?? 0);
    } catch {
      setError(tu("errors.failed", { mb: MAX_MB }));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => { setOpen(true); setDone(null); setError(null); }} aria-label={t("button")} title={t("button")} data-replace={fileKey}>
        <Replace className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o && done !== null) router.refresh(); }}>
        <DialogContent className="sm:max-w-md" id="replace-dialog">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription className="break-all font-mono text-xs">{name}</DialogDescription>
          </DialogHeader>
          {done !== null ? (
            <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" id="replace-done">
              {t("done", { n: done })}
            </p>
          ) : (
            <div className="space-y-3 text-sm">
              {/* eslint-disable-next-line @next/next/no-img-element -- the school's own picture (signed when private) */}
              {preview && <img src={preview} alt="" className="mx-auto max-h-40 rounded border object-contain" />}
              {uses.length > 0 ? (
                <div id="replace-uses">
                  <p className="font-medium">{t("where")}</p>
                  <ul className="list-disc space-y-0.5 ps-5">{uses.map((u, i) => <li key={i}>{u}</li>)}</ul>
                </div>
              ) : (
                <p className="text-muted-foreground">{t("unused")}</p>
              )}
              <p className="text-muted-foreground">{t("note")}</p>
              {error && <p role="alert" className="text-destructive" id="replace-error">{error}</p>}
              <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="replace-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void send(f); }} />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => { setOpen(false); if (done !== null) router.refresh(); }}>{done !== null ? t("close") : t("cancel")}</Button>
            {done === null && (
              <Button type="button" size="sm" disabled={busy} onClick={() => input.current?.click()} id="replace-choose">
                <Replace className="size-4" />{busy ? t("uploading") : t("choose")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "Shrink": one picture (from its row) or the ticked ones (from the bar). */
export function ShrinkButton({ keys, back, variant = "row" }: { keys: string[]; back: string; variant?: "row" | "bar" }) {
  const t = useTranslations("files.shrink");
  const size = useSize();
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<"light" | "medium" | "custom">("light");
  const [custom, setCustom] = useState({ maxSide: "", maxKb: "" });
  const [measured, setMeasured] = useState(""); // the choice the last "check" was for: apply only after checking this one
  const choice = JSON.stringify([level, level === "custom" ? custom : null]);
  const [state, measure, measuring] = useActionState<ShrinkPreviewState, FormData>(shrinkPreviewAction, {});
  const keyInputs = keys.map((k) => <input key={k} type="hidden" name="key" value={k} />);
  const fresh = state.at !== undefined && !state.error && measured === choice;

  return (
    <>
      {variant === "row" ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={t("button")} title={t("button")} data-shrink={keys[0]}>
          <ImageDown className="size-4" />
        </Button>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} id="bulk-shrink">
          <ImageDown className="size-4" />{t("many", { n: keys.length })}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" id="shrink-dialog">
          <DialogHeader>
            <DialogTitle>{keys.length === 1 ? t("title") : t("titleMany", { n: keys.length })}</DialogTitle>
            <DialogDescription>{t("hint")}</DialogDescription>
          </DialogHeader>
          <form action={measure} onSubmit={() => setMeasured(choice)} className="space-y-3" id="shrink-measure">
            {keyInputs}
            <fieldset className="grid gap-2 sm:grid-cols-3">
              <legend className="sr-only">{t("level")}</legend>
              {(["light", "medium", "custom"] as const).map((l) => (
                <label key={l} className="flex cursor-pointer flex-col rounded-md border p-2 text-sm has-checked:border-primary has-checked:bg-primary/5">
                  <span className="flex items-center gap-2 font-medium">
                    <input type="radio" name="level" value={l} checked={level === l} onChange={() => setLevel(l)} className="accent-primary" />
                    {t(`levels.${l}`)}
                  </span>
                  <span className="text-xs text-muted-foreground">{t(`levelHints.${l}`)}</span>
                </label>
              ))}
            </fieldset>
            {level === "custom" && (
              <div className="flex flex-wrap gap-3" id="shrink-custom">
                <label className="space-y-1 text-xs text-muted-foreground">{t("maxSide")}<Input name="maxSide" inputMode="numeric" placeholder="1600" className="w-28" value={custom.maxSide} onChange={(e) => setCustom((c) => ({ ...c, maxSide: e.target.value }))} /></label>
                <label className="space-y-1 text-xs text-muted-foreground">{t("maxKb")}<Input name="maxKb" inputMode="numeric" placeholder="300" className="w-28" value={custom.maxKb} onChange={(e) => setCustom((c) => ({ ...c, maxKb: e.target.value }))} /></label>
              </div>
            )}
            <Button type="submit" variant="outline" size="sm" disabled={measuring} id="shrink-check">{measuring ? t("checking") : t("check")}</Button>
          </form>

          {state.error && <p role="alert" className="text-sm text-destructive" id="shrink-error">{t(`errors.${state.error}`)}</p>}
          {fresh && (
            <div className="space-y-2 text-sm" id="shrink-result">
              <p className="text-base font-semibold tabular-nums">{t("result", { before: size(state.before!), after: size(state.after!) })}</p>
              {keys.length > 1 && <p className="text-muted-foreground">{t("worth", { n: state.worth!, of: state.files! })}</p>}
              {state.worth === 0 && <p className="text-muted-foreground">{t("nothingToGain")}</p>}
              {state.picture && (
                // eslint-disable-next-line @next/next/no-img-element -- the shrunk result, only shown here
                <img src={state.picture} alt={t("after")} className="mx-auto max-h-56 rounded border object-contain" id="shrink-picture" />
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("note")}</p>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <form action={shrinkFilesAction}>
              {keyInputs}
              <input type="hidden" name="back" value={back} />
              <input type="hidden" name="level" value={level} />
              {level === "custom" && (
                <>
                  <input type="hidden" name="maxSide" value={custom.maxSide} />
                  <input type="hidden" name="maxKb" value={custom.maxKb} />
                </>
              )}
              <Submit id="shrink-apply" disabled={!fresh || state.worth === 0}><ImageDown className="size-4" />{t("apply")}</Submit>
            </form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "Move all unused files to the trash": how many and how big first; optionally only those older than 30 days. */
export function UnusedButton({ count, bytes, oldCount, back }: { count: number; bytes: number; oldCount: number; back: string }) {
  const t = useTranslations("files.unusedCard");
  const size = useSize();
  const [open, setOpen] = useState(false);
  const [onlyOld, setOnlyOld] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} id="unused-all" disabled={count === 0}>
        <Trash2 className="size-4" />{t("button")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" id="unused-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><TriangleAlert className="size-5 text-amber-600" />{t("title", { n: onlyOld ? oldCount : count })}</DialogTitle>
            <DialogDescription>{t("hint", { size: size(bytes) })}</DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={onlyOld} onChange={(e) => setOnlyOld(e.target.checked)} className="mt-0.5 size-4 accent-primary" id="unused-old" />
            <span>{t("onlyOld", { n: oldCount })}</span>
          </label>
          <p className="text-sm text-muted-foreground">{t("note")}</p>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <form action={trashUnusedAction}>
              <input type="hidden" name="back" value={back} />
              {onlyOld && <input type="hidden" name="old" value="1" />}
              <Submit variant="destructive" id="unused-confirm" disabled={(onlyOld ? oldCount : count) === 0}><Trash2 className="size-4" />{t("confirm")}</Submit>
            </form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
