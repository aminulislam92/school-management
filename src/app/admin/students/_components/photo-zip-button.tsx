"use client";

// T2.22: beside the Excel button on the student list — "Download photos (ZIP)". A small window says
// how many on this list have a photo and how many don't, lets one pick the size (the board's square,
// or as it is), and the link downloads the ZIP of the same list.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Images } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PHOTO_SIZES, PHOTO_ZIP_LIMIT, type PhotoSize } from "@/server/students/photo-zip-rules";

export function PhotoZipButton({ query, counts }: { query: string; counts: { total: number; withPhoto: number; missing: number; tooMany: boolean } }) {
  const t = useTranslations("studentPhotos");
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<PhotoSize>("board");
  const href = `/api/students/photos?${query}${query ? "&" : ""}size=${size}`;
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} id="photo-zip-open">
        <Images className="size-4" />
        {t("button")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" id="photo-zip-dialog">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("hint")}</DialogDescription>
          </DialogHeader>
          {counts.tooMany ? (
            <p role="alert" className="text-sm text-destructive">{t("tooMany", { n: counts.total, max: PHOTO_ZIP_LIMIT })}</p>
          ) : (
            <>
              <p className="text-sm" id="photo-zip-counts">
                {t("counts", { have: counts.withPhoto, missing: counts.missing })}
                {counts.missing > 0 && <span className="block text-xs text-muted-foreground">{t("missingNote")}</span>}
              </p>
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium">{t("size")}</legend>
                {PHOTO_SIZES.map((s) => (
                  <label key={s} className="flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input type="radio" name="photo-size" value={s} checked={size === s} onChange={() => setSize(s)} className="mt-0.5 accent-primary" />
                    <span>
                      {t(`sizes.${s}`)}
                      <span className="block text-xs text-muted-foreground">{t(`sizeHints.${s}`)}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <p className="text-xs text-muted-foreground">{t("names")}</p>
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            {!counts.tooMany && counts.withPhoto > 0 && (
              <a href={href} download className={buttonVariants()} id="photo-zip-download" onClick={() => setTimeout(() => setOpen(false), 300)}>
                {t("download")}
              </a>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
