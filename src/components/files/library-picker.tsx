"use client";
// T18.7: "from earlier pictures" — a button beside a website place's upload button. It opens the
// school's earlier website pictures (/api/files/library: newest first, a search, pages); picking one
// asks the server whether it is too small for this place, warns if so, then hands the picture's key
// to the place's own upload (which posts `from` instead of `file`: the server copies and cuts it).
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Images, Search, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PickTarget } from "@/server/files/image-rules";

type Item = { key: string; kind: string; bytes: number; url: string; at: string };
type Page = { files: Item[]; total: number; page: number; pages: number };

export function LibraryPicker({ target, onPick, disabled, size = "sm", variant = "outline", className }: {
  target: PickTarget;
  onPick: (key: string) => void;
  disabled?: boolean;
  size?: "sm" | "default";
  variant?: "outline" | "secondary" | "ghost";
  className?: string;
}) {
  const t = useTranslations("files.library");
  const tk = useTranslations("files.kinds");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState({ q: "", page: 1 });
  const [data, setData] = useState<Page | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [small, setSmall] = useState<Item | null>(null); // a picked picture that is too small: ask first
  const [checking, setChecking] = useState<string | null>(null);

  // Loads on the user's action (open, search, page), not in an effect.
  async function load(query: string, page: number) {
    setAsked({ q: query, page });
    setLoading(true);
    setError(false);
    try {
      const p = new URLSearchParams({ for: target, page: String(page), ...(query ? { q: query } : {}) });
      const res = (await (await fetch(`/api/files/library?${p}`)).json()) as { ok: boolean } & Page;
      if (!res.ok) throw new Error();
      setData(res);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  async function choose(item: Item) {
    setChecking(item.key);
    try {
      const res = (await (await fetch(`/api/files/library?${new URLSearchParams({ for: target, check: item.key })}`)).json()) as { ok: boolean; small?: boolean };
      if (!res.ok) return setError(true);
      if (res.small) return setSmall(item);
      place(item.key);
    } catch {
      setError(true);
    } finally {
      setChecking(null);
    }
  }
  function place(key: string) {
    setSmall(null);
    setOpen(false);
    onPick(key);
  }
  const kb = (b: number) => (b < 1024 * 1024 ? t("kb", { n: Math.max(1, Math.round(b / 1024)) }) : t("mb", { n: format.number(b / 1024 / 1024, { maximumFractionDigits: 1 }) }));

  return (
    <>
      <Button type="button" variant={variant} size={size} disabled={disabled} onClick={() => { setOpen(true); void load(asked.q, asked.page); }} className={className} data-library={target}>
        <Images className="size-4" />
        {t("open")}
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setSmall(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" id="library-dialog">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("hint")}</DialogDescription>
          </DialogHeader>

          {small ? (
            <div className="space-y-3" id="library-small">
              <div className="flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                <TriangleAlert className="size-5 shrink-0" />
                <p>{t("small")}</p>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element -- the school's own small public picture */}
              <img src={small.url} alt="" className="mx-auto max-h-48 rounded border object-contain" />
              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setSmall(null)}>{t("another")}</Button>
                <Button type="button" size="sm" onClick={() => place(small.key)} id="library-anyway">{t("anyway")}</Button>
              </DialogFooter>
            </div>
          ) : (
            <>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void load(q.trim(), 1); }} role="search">
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} maxLength={100} aria-label={t("search")} id="library-q" />
                <Button type="submit" variant="outline"><Search className="size-4" /><span className="sr-only sm:not-sr-only">{t("find")}</span></Button>
              </form>
              {error && <p role="alert" className="text-sm text-destructive">{t("failed")}</p>}
              {loading && !data ? (
                <p className="py-8 text-center text-sm text-muted-foreground">{t("loading")}</p>
              ) : data && data.files.length === 0 ? (
                <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground" id="library-empty">{asked.q ? t("noneFound") : t("none")}</p>
              ) : (
                data && (
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" id="library-grid" aria-busy={loading}>
                    {data.files.map((f) => (
                      <li key={f.key}>
                        <button
                          type="button"
                          onClick={() => void choose(f)}
                          disabled={checking !== null}
                          className="group block w-full overflow-hidden rounded-md border text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                          data-pick={f.key}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- the school's own public picture */}
                          <img src={f.url} alt={tk(f.kind)} loading="lazy" className="aspect-[4/3] w-full bg-muted object-cover transition group-hover:opacity-90" />
                          <span className="block truncate px-2 py-1 text-xs">
                            {checking === f.key ? t("checking") : tk(f.kind)}
                            <span className="text-muted-foreground"> · {kb(f.bytes)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              )}
              {data && data.pages > 1 && (
                <div className="flex items-center justify-center gap-2 text-sm">
                  <Button type="button" variant="outline" size="sm" disabled={data.page <= 1 || loading} onClick={() => void load(asked.q, data.page - 1)} aria-label={t("prev")}><ChevronLeft className="size-4" /></Button>
                  <span className="tabular-nums">{t("page", { page: data.page, pages: data.pages })}</span>
                  <Button type="button" variant="outline" size="sm" disabled={data.page >= data.pages || loading} onClick={() => void load(asked.q, data.page + 1)} aria-label={t("next")}><ChevronRight className="size-4" /></Button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
