"use client";

// The school panel's search (top bar; Ctrl+K or ⌘K, or "/" when not typing somewhere): a window with
// a box and, as one types (2+ letters, 250 ms after the last key), what /api/admin/search finds —
// grouped by kind: pages, students (with "take fees" and "ID card" when allowed), guardians, staff,
// receipts. ↑ ↓ choose, Enter opens, Esc closes; the focus goes back where it was.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CreditCard, IdCard, Search } from "lucide-react";
import { Marked } from "@/app/_site/marked";
import { buttonVariants } from "@/components/ui/button";

type Hit = {
  kind: "page" | "manual" | "student" | "guardian" | "staff" | "receipt"; id: string; title: string; sub?: string; href: string;
  badge?: "left"; actions?: { key: "collect" | "idCard"; href: string; newTab?: boolean }[];
};
type Found = { q: string; hits: Hit[]; terms: string[] } | null;
const ORDER: Hit["kind"][] = ["page", "manual", "student", "guardian", "staff", "receipt"];
const noSubscribe = () => () => {};

export function PanelSearch() {
  const t = useTranslations("panelSearch");
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const asking = useRef<AbortController | null>(null);
  const [found, setFound] = useState<Found>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const mac = useSyncExternalStore(noSubscribe, () => /Mac|iPhone|iPad/.test(navigator.platform), () => false); // the key's name, known only in the browser

  const open = useCallback(() => {
    const d = dialog.current;
    if (!d || d.open) return;
    d.showModal();
    input.current?.select();
  }, []);
  const reset = () => {
    window.clearTimeout(timer.current);
    asking.current?.abort();
    setFound(null);
    setBusy(false);
    setFailed(false);
    setActive(0);
    if (input.current) input.current.value = "";
  };

  // Ctrl+K / ⌘K anywhere; "/" when the visitor isn't typing in a box
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); open(); return; }
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); open(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const ask = (q: string) => {
    window.clearTimeout(timer.current);
    asking.current?.abort();
    setActive(0);
    setFailed(false);
    if ([...q.trim()].length < 2) { setFound(null); setBusy(false); return; }
    setBusy(true);
    timer.current = window.setTimeout(async () => {
      const ctl = new AbortController();
      asking.current = ctl;
      try {
        const r = await fetch(`/api/admin/search?q=${encodeURIComponent(q)}`, { signal: ctl.signal });
        if (!r.ok) throw new Error(String(r.status));
        const data = await r.json();
        setFound({ q, hits: data.hits ?? [], terms: data.terms ?? [] });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setFailed(true);
      } finally {
        if (asking.current === ctl) setBusy(false);
      }
    }, 250);
  };

  const hits = found ? ORDER.flatMap((k) => found.hits.filter((h) => h.kind === k)) : [];
  const go = (h: Hit) => { dialog.current?.close(); router.push(h.href); };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!hits.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % hits.length); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i - 1 + hits.length) % hits.length); }
    if (e.key === "Enter") { e.preventDefault(); go(hits[Math.min(active, hits.length - 1)]); }
  };

  return (
    <>
      <button type="button" onClick={open} id="panel-search-open" aria-keyshortcuts="Control+K Meta+K"
        className={buttonVariants({ variant: "outline", size: "sm", className: "gap-2 text-muted-foreground max-sm:size-8 max-sm:px-0 sm:w-44 sm:justify-start" })}>
        <Search className="size-4" aria-hidden />
        <span className="max-sm:sr-only">{t("open")}</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1 text-[10px] font-medium sm:inline">{mac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <dialog ref={dialog} aria-label={t("label")} onClose={reset} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        className="mx-auto mt-[8vh] w-[min(40rem,calc(100vw-1rem))] max-w-none overflow-hidden rounded-xl border bg-popover p-0 text-popover-foreground shadow-2xl backdrop:bg-black/40 max-sm:mt-2 open:motion-safe:animate-in open:motion-safe:fade-in open:motion-safe:zoom-in-95">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input ref={input} type="search" autoComplete="off" maxLength={60} placeholder={t("placeholder")} aria-label={t("label")}
            role="combobox" aria-expanded={hits.length > 0} aria-controls="panel-search-list" aria-autocomplete="list"
            aria-activedescendant={hits.length ? `panel-search-${hits[Math.min(active, hits.length - 1)].id}` : undefined}
            onChange={(e) => ask(e.target.value)} onKeyDown={onKey}
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground" />
          <kbd className="hidden rounded border bg-muted px-1.5 text-[10px] text-muted-foreground sm:inline">Esc</kbd>
        </div>
        <div className="max-h-[min(60vh,32rem)] overflow-y-auto p-2">
          {!found && !busy && !failed && <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t("hint")}</p>}
          {busy && !found && <p className="px-2 py-6 text-center text-sm text-muted-foreground" role="status">{t("searching")}</p>}
          {failed && <p className="px-2 py-6 text-center text-sm text-destructive" role="alert">{t("failed")}</p>}
          {found && hits.length === 0 && !failed && <p className="px-2 py-6 text-center text-sm text-muted-foreground" role="status">{t("none", { q: found.q })}</p>}
          {found && hits.length > 0 && (
            <ul id="panel-search-list" role="listbox" aria-label={t("results")}>
              {hits.map((h, i) => (
                <li key={h.id} role="presentation">
                  {(i === 0 || hits[i - 1].kind !== h.kind) && <p className="px-2 pb-1 pt-3 text-xs font-medium text-muted-foreground first:pt-1" role="presentation">{t(`kinds.${h.kind}`)}</p>}
                  <div id={`panel-search-${h.id}`} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)}
                    className={`flex items-center gap-2 rounded-md px-2 py-2 ${i === active ? "bg-accent text-accent-foreground" : ""}`}>
                    <a href={h.href} onClick={(e) => { e.preventDefault(); go(h); }} tabIndex={-1} className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium"><Marked text={h.title} terms={found.terms} /></span>
                        {h.badge && <span className="shrink-0 rounded bg-muted px-1.5 text-[10px] text-muted-foreground">{t(`badge.${h.kind as "student"}`)}</span>}
                      </span>
                      {h.sub && <span className="block truncate text-xs text-muted-foreground"><Marked text={h.sub} terms={found.terms} /></span>}
                    </a>
                    {h.actions?.map((a) => (
                      <a key={a.key} href={a.href} {...(a.newTab ? { target: "_blank", rel: "noopener" } : {})}
                        onClick={(e) => { if (!a.newTab) { e.preventDefault(); dialog.current?.close(); router.push(a.href); } }}
                        className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0 gap-1" })} title={t(`actions.${a.key}`)}>
                        {a.key === "collect" ? <CreditCard className="size-3.5" aria-hidden /> : <IdCard className="size-3.5" aria-hidden />}
                        <span className="max-sm:sr-only">{t(`actions.${a.key}`)}</span>
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="hidden border-t px-3 py-2 text-xs text-muted-foreground sm:block">{t("keys")}</p>
      </dialog>
    </>
  );
}
