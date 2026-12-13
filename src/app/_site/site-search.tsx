"use client";

// The search box in a school's website menu bar: 🔍 opens a bar under the menu with the box;
// as the visitor types (2+ letters, 300 ms after the last key) up to 6 suggestions come from
// /api/site/search — ↑ ↓ choose, Enter opens; Enter on the words alone (or the button) opens the
// full results, /search?q=… (also without JavaScript: it is an ordinary GET form). Esc, ✕ or a
// click elsewhere closes it, and the focus goes back to 🔍.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import { SEARCH_MAX, SEARCH_MIN } from "@/server/school/site-search-rules";
import { Marked } from "./marked";

type Hit = { kind: string; id: string; title: string; sub: string | null; href: string };
type Found = { q: string; hits: Hit[]; total: number; terms: string[] } | { q: string; error: "tooMany" } | null;

export function SiteSearch() {
  const t = useTranslations("site.search");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Found>(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const asking = useRef<AbortController | null>(null);

  const close = useCallback((focusBack = true) => {
    setOpen(false);
    setFound(null);
    setActive(-1);
    window.clearTimeout(timer.current);
    asking.current?.abort();
    if (focusBack) toggle.current?.focus();
  }, []);

  // a click or tap anywhere else closes it (the focus stays where the visitor put it)
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, close]);

  const ask = (q: string) => {
    window.clearTimeout(timer.current);
    asking.current?.abort();
    setActive(-1);
    if ([...q.trim()].length < SEARCH_MIN) { setFound(null); setBusy(false); return; }
    setBusy(true);
    timer.current = window.setTimeout(async () => {
      const ctl = new AbortController();
      asking.current = ctl;
      try {
        const r = await fetch(`/api/site/search?q=${encodeURIComponent(q)}`, { signal: ctl.signal });
        const data = await r.json();
        setFound(r.status === 429 ? { q, error: "tooMany" } : { q, hits: data.hits ?? [], total: data.total ?? 0, terms: data.terms ?? [] });
      } catch {
        // aborted by the next key, or offline: the full search still works with Enter
      } finally {
        if (asking.current === ctl) setBusy(false);
      }
    }, 300);
  };

  const hits = found && "hits" in found ? found.hits : [];
  const listOpen = open && !!found;
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (!hits.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % hits.length); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= 0 ? hits.length - 1 : i - 1)); }
    if (e.key === "Enter" && active >= 0) { e.preventDefault(); const h = hits[active]; close(false); router.push(h.href); }
  };

  return (
    <div ref={root} className="flex shrink-0">
      <button ref={toggle} type="button" onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} aria-controls="site-search-bar"
        aria-label={open ? t("close") : t("open")} title={open ? t("close") : t("open")} id="site-search-toggle"
        className="grid h-11 w-11 place-items-center text-white/90 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white aria-expanded:bg-white/15">
        {open ? <X className="size-5" aria-hidden /> : <Search className="size-5" aria-hidden />}
      </button>
      {open && (
        <div id="site-search-bar" className="absolute inset-x-0 top-full border-b border-[#E2E6EA] bg-white text-[#17212B] shadow-[0_10px_24px_-12px_rgba(0,0,0,0.35)]">
          <div className="mx-auto site-wide px-4 py-3">
            <form action="/search" role="search" className="flex gap-2" onSubmit={() => close(false)}>
              <input ref={input} type="search" name="q" maxLength={SEARCH_MAX} autoComplete="off" placeholder={t("placeholder")} aria-label={t("label")}
                role="combobox" aria-expanded={listOpen} aria-controls="site-search-list" aria-autocomplete="list"
                aria-activedescendant={active >= 0 ? `site-search-${hits[active]?.id}` : undefined}
                onChange={(e) => ask(e.target.value)} onKeyDown={onKey}
                className="h-11 min-w-0 flex-1 border border-[#C9D1D9] bg-white px-3 text-base outline-none focus:border-[var(--site-main)] focus:ring-2 focus:ring-[var(--site-main)]/25" />
              <button type="submit" className="inline-flex h-11 items-center gap-2 bg-[var(--site-main)] px-4 font-semibold text-white hover:bg-[var(--site-deep)]">
                <Search className="size-4" aria-hidden /><span className="max-sm:sr-only">{t("go")}</span>
              </button>
            </form>
            {busy && !found && <p className="pt-3 text-sm text-[#56616D]" role="status">{t("searching")}</p>}
            {found && "error" in found && <p className="pt-3 text-sm text-[#B42318]" role="alert">{t("tooMany")}</p>}
            {found && "hits" in found && (
              <div className="pt-2">
                {hits.length === 0 ? (
                  <p className="py-2 text-sm text-[#56616D]" role="status">{t("none", { q: found.q })}</p>
                ) : (
                  <ul id="site-search-list" role="listbox" aria-label={t("suggestions")} className="max-h-[60vh] divide-y divide-[#EEF1F4] overflow-y-auto">
                    {hits.map((h, i) => (
                      <li key={h.id} id={`site-search-${h.id}`} role="option" aria-selected={i === active}>
                        <a href={h.href} onClick={(e) => { e.preventDefault(); close(false); router.push(h.href); }} onMouseEnter={() => setActive(i)}
                          className={`flex items-baseline gap-3 px-2 py-2.5 ${i === active ? "bg-[var(--site-tint)]" : ""}`}>
                          <span className="w-20 shrink-0 text-xs font-medium uppercase tracking-wide text-[var(--site-main)]">{t(`kinds.${h.kind as "page"}`)}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium"><Marked text={h.title || t("untitled")} terms={found.terms} /></span>
                            {h.sub && <span className="block truncate text-sm text-[#56616D]"><Marked text={h.sub} terms={found.terms} /></span>}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {found.total > 0 && (
                  <a href={`/search?q=${encodeURIComponent(found.q)}`} onClick={() => close(false)} className="mt-1 inline-block py-2 text-sm font-semibold text-[var(--site-main)] hover:underline">
                    {t("all", { n: found.total })}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
