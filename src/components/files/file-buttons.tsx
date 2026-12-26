"use client";
// The file manager's buttons (T18.4): delete (an alert first — where the file is used and what
// deleting does), restore, delete for good. Plain forms posting to server actions that come back to
// the page with a note. BulkFiles: tick many rows (or the whole page) and delete / restore /
// delete for good at once — the same alert, summed up.
import { createContext, useContext, useState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { RotateCcw, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ShrinkButton } from "./rework-buttons";
import { purgeFileAction, purgeFilesAction, restoreFileAction, restoreFilesAction, trashFileAction, trashFilesAction } from "@/server/files/trash-actions";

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

// ── Many at once ────────────────────────────────────────────────────────

type BulkItem = { key: string; name: string; uses: { place: string; text: string }[]; shrink?: boolean };
type Bulk = { selected: ReadonlySet<string>; toggle: (key: string) => void; setAll: (on: boolean) => void; total: number };
const BulkContext = createContext<Bulk | null>(null);
const SHOW_USES = 8;

function useBulk() {
  const b = useContext(BulkContext);
  if (!b) throw new Error("inside <BulkFiles> only");
  return b;
}

const keyInputs = (keys: Iterable<string>) => [...keys].map((k) => <input key={k} type="hidden" name="key" value={k} />);

/** The ticked rows and the bar above the table: "n selected — delete" (files) or "restore / delete for good" (trash). */
export function BulkFiles({ mode, back, items, children }: { mode: "files" | "trash"; back: string; items: BulkItem[]; children: React.ReactNode }) {
  const t = useTranslations("files");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(false);
  const bulk: Bulk = {
    selected,
    total: items.length,
    toggle: (key) => setSelected((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    }),
    setAll: (on) => setSelected(on ? new Set(items.map((i) => i.key)) : new Set()),
  };
  const chosen = items.filter((i) => selected.has(i.key));
  const used = chosen.filter((i) => i.uses.length > 0);
  const uses = used.flatMap((i) => i.uses);
  const places = [...new Set(uses.map((u) => u.place))];
  const n = chosen.length;

  return (
    <BulkContext.Provider value={bulk}>
      {n > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-md border bg-background/95 px-3 py-2 text-sm shadow-sm backdrop-blur" id="bulk-bar" data-selected={n}>
          <span className="font-medium tabular-nums">{t("selected", { n })}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => bulk.setAll(false)}>{t("clearSelection")}</Button>
          <div className="ms-auto flex flex-wrap gap-1">
            {/* T18.9: the ticked pictures that can be shrunk */}
            {mode === "files" && chosen.some((i) => i.shrink) && <ShrinkButton keys={chosen.filter((i) => i.shrink).map((i) => i.key)} back={back} variant="bar" />}
            {mode === "trash" && (
              <form action={restoreFilesAction}>
                {keyInputs(selected)}
                <input type="hidden" name="back" value={back} />
                <Submit variant="outline" id="bulk-restore"><RotateCcw className="size-4" />{t("restoreMany", { n })}</Submit>
              </form>
            )}
            <Button type="button" variant="destructive" size="sm" onClick={() => setOpen(true)} id="bulk-delete">
              <Trash2 className="size-4" />{mode === "files" ? t("deleteMany", { n }) : t("purgeMany", { n })}
            </Button>
          </div>
        </div>
      )}
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" id="bulk-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {(mode === "trash" || used.length > 0) && <TriangleAlert className={mode === "trash" ? "size-5 text-destructive" : "size-5 text-amber-600"} />}
              {mode === "trash" ? t("purgeManyTitle", { n }) : used.length > 0 ? t("trashManyUsedTitle", { n, used: used.length }) : t("trashManyTitle", { n })}
            </DialogTitle>
            <DialogDescription>{mode === "trash" ? t("purgeNote") : t("trashNote", { days: 30 })}</DialogDescription>
          </DialogHeader>
          {mode === "files" && used.length > 0 && (
            <div className="space-y-2 text-sm" id="bulk-uses">
              <p className="font-medium">{t("usedNow")}</p>
              <ul className="list-disc space-y-0.5 ps-5">
                {uses.slice(0, SHOW_USES).map((u, i) => <li key={i}>{u.text}</li>)}
                {uses.length > SHOW_USES && <li className="list-none text-muted-foreground">{t("andMore", { n: uses.length - SHOW_USES })}</li>}
              </ul>
              <p className="font-medium">{t("whatHappens")}</p>
              <ul className="list-disc space-y-0.5 ps-5 text-amber-800 dark:text-amber-300">{places.map((p) => <li key={p}>{t(`effects.${p}`)}</li>)}</ul>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <form action={mode === "files" ? trashFilesAction : purgeFilesAction}>
              {keyInputs(selected)}
              <input type="hidden" name="back" value={back} />
              <Submit id="bulk-confirm"><Trash2 className="size-4" />{mode === "trash" ? t("purgeNow") : used.length > 0 ? t("trashAnyway") : t("toTrash")}</Submit>
            </form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </BulkContext.Provider>
  );
}

/** A row's tick box. */
export function RowCheck({ fileKey, name }: { fileKey: string; name: string }) {
  const t = useTranslations("files");
  const b = useBulk();
  return <input type="checkbox" className="size-4 accent-primary" checked={b.selected.has(fileKey)} onChange={() => b.toggle(fileKey)} aria-label={t("selectOne", { name })} data-check={fileKey} />;
}

/** The header's tick box: the whole page on / off. */
export function AllCheck() {
  const t = useTranslations("files");
  const b = useBulk();
  const all = b.total > 0 && b.selected.size === b.total;
  return (
    <input
      type="checkbox"
      className="size-4 accent-primary"
      checked={all}
      ref={(el) => {
        if (el) el.indeterminate = b.selected.size > 0 && !all;
      }}
      onChange={() => b.setAll(!all)}
      aria-label={t("selectAll")}
      id="check-all"
    />
  );
}
