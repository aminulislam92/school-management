"use client";
// The file manager's buttons (T18.4): delete (an alert first — where the file is used and what
// deleting does), restore, delete for good. Plain forms posting to server actions that come back to
// the page with a note.
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { RotateCcw, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { purgeFileAction, restoreFileAction, trashFileAction } from "@/server/files/trash-actions";

function Submit({ children, variant = "destructive", id }: { children: React.ReactNode; variant?: "destructive" | "outline"; id?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size="sm" disabled={pending} id={id}>
      {children}
    </Button>
  );
}

/** "Delete": a file in use shows where and what happens first; an unused one just asks. */
export function TrashFileButton({ fileKey, back, name, uses }: { fileKey: string; back: string; name: string; uses: { place: string; text: string }[] }) {
  const t = useTranslations("files");
  const [open, setOpen] = useState(false);
  const places = [...new Set(uses.map((u) => u.place))];
  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={t("delete")} title={t("delete")} data-trash={fileKey}>
        <Trash2 className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" id="trash-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {uses.length > 0 && <TriangleAlert className="size-5 text-amber-600" />}
              {uses.length > 0 ? t("trashUsedTitle") : t("trashTitle")}
            </DialogTitle>
            <DialogDescription className="break-all font-mono text-xs">{name}</DialogDescription>
          </DialogHeader>
          {uses.length > 0 && (
            <div className="space-y-2 text-sm" id="trash-uses">
              <p className="font-medium">{t("usedNow")}</p>
              <ul className="list-disc space-y-0.5 ps-5">{uses.map((u, i) => <li key={i}>{u.text}</li>)}</ul>
              <p className="font-medium">{t("whatHappens")}</p>
              <ul className="list-disc space-y-0.5 ps-5 text-amber-800 dark:text-amber-300">{places.map((p) => <li key={p}>{t(`effects.${p}`)}</li>)}</ul>
            </div>
          )}
          <p className="text-sm text-muted-foreground">{t("trashNote", { days: 30 })}</p>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <form action={trashFileAction}>
              <input type="hidden" name="key" value={fileKey} />
              <input type="hidden" name="back" value={back} />
              <Submit id="trash-confirm"><Trash2 className="size-4" />{uses.length > 0 ? t("trashAnyway") : t("toTrash")}</Submit>
            </form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "Restore" (back to its place if still empty) and "delete for good" (asks first). */
export function TrashRowButtons({ fileKey, back, name }: { fileKey: string; back: string; name: string }) {
  const t = useTranslations("files");
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap justify-end gap-1">
      <form action={restoreFileAction}>
        <input type="hidden" name="key" value={fileKey} />
        <input type="hidden" name="back" value={back} />
        <Submit variant="outline"><RotateCcw className="size-4" />{t("restore")}</Submit>
      </form>
      <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setOpen(true)} data-purge={fileKey}>
        {t("purge")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" id="purge-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><TriangleAlert className="size-5 text-destructive" />{t("purgeTitle")}</DialogTitle>
            <DialogDescription className="break-all font-mono text-xs">{name}</DialogDescription>
          </DialogHeader>
          <p className="text-sm">{t("purgeNote")}</p>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <form action={purgeFileAction}>
              <input type="hidden" name="key" value={fileKey} />
              <input type="hidden" name="back" value={back} />
              <Submit id="purge-confirm"><Trash2 className="size-4" />{t("purgeNow")}</Submit>
            </form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
