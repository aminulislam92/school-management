"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** The class's link, ready to pass on; the box is selected too, for a browser that refuses to copy. */
export function CopyLink({ url }: { url: string }) {
  const t = useTranslations("entryOffice");
  const [done, setDone] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  return (
    <span className="flex min-w-0 grow items-center gap-2 sm:grow-0">
      <Input ref={box} readOnly value={url} aria-label={t("link")} onFocus={(e) => e.currentTarget.select()} className="h-8 min-w-0 font-mono text-xs sm:w-72" />
      <Button type="button" variant="outline" size="sm" onClick={() => {
        box.current?.select();
        navigator.clipboard?.writeText(url).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }, () => {});
      }}>{done ? <Check className="size-4" /> : <Copy className="size-4" />}{t(done ? "copied" : "copy")}</Button>
    </span>
  );
}
