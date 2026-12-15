"use client";

// "দেখিয়ে দিন": a tour of the real page, opened from a manual chapter as <page>?tour=<chapter>.
// One step at a time the page darkens round one part of it (an element by its id) and a card says
// what to do there; the part itself stays usable — type into it, tick it. ‹ আগের, পরের ›, ✕ or Esc
// end it (the ?tour= goes from the address). A part that isn't on the page yet (e.g. before a
// student is chosen) is said so, in the middle of the screen. It saves nothing: the real "save"
// is the user's own click.
import { useEffect, useEffectEvent, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { HelpItem } from "./manual-help";

type Box = { top: number; left: number; width: number; height: number } | null;

export function ManualTour({ items }: { items: HelpItem[] }) {
  const t = useTranslations("manual.tour");
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const slug = params.get("tour");
  const tour = items.find((i) => i.slug === slug && (pathname === i.page || pathname.startsWith(`${i.page}/`)));
  const steps = tour?.tour ?? [];
  const [at, setAt] = useState(0);
  const [box, setBox] = useState<Box>(null);
  const step = steps[Math.min(at, steps.length - 1)];

  // a plain function: the React Compiler memoizes it (a hand-written useCallback here failed lint)
  const end = () => {
    const p = new URLSearchParams(params.toString());
    p.delete("tour");
    const q = p.toString();
    setAt(0);
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };
  // Esc reads the latest `end` without re-adding the key listener on every render
  const onEscape = useEffectEvent(() => end());

  // where the step's part is now (it moves as the page scrolls or the window changes)
  useEffect(() => {
    if (!step) return;
    const el = document.getElementById(step.target);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = document.getElementById(step.target)?.getBoundingClientRect();
        setBox(r && r.width + r.height > 0 ? { top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12 } : null);
      });
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    const again = window.setInterval(measure, 500); // the page may still be drawing (a list arriving)
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(again);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [step]);

  useEffect(() => {
    if (!step) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onEscape(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  if (!tour || !step) return null;
  const last = at >= steps.length - 1;
  // the card under the part, or above it when there is no room below; in the middle when it is missing
  const below = box && box.top + box.height + 190 < window.innerHeight;
  const cardStyle: React.CSSProperties = box
    ? { top: below ? box.top + box.height + 10 : Math.max(10, box.top - 190), left: Math.min(Math.max(10, box.left), window.innerWidth - 340) }
    : { top: "40%", left: "50%", transform: "translate(-50%, -50%)" };

  return (
    <div className="pointer-events-none fixed inset-0 z-[70]" id="manual-tour-layer">
      {box ? (
        <div className="absolute rounded-lg ring-4 ring-amber-400 transition-all duration-300" style={{ ...box, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.55)" }} />
      ) : (
        <div className="absolute inset-0 bg-black/55" />
      )}
      <div role="dialog" aria-live="polite" aria-label={tour.title} className="pointer-events-auto absolute w-[min(20rem,calc(100vw-20px))] rounded-xl border bg-popover p-4 text-popover-foreground shadow-2xl" style={cardStyle}>
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-[1.02rem] leading-7">{step.text}</p>
          <button type="button" onClick={end} aria-label={t("close")} title={t("close")} className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-muted"><X className="size-4" /></button>
        </div>
        {!box && <p className="mt-2 text-sm text-muted-foreground">{t("missing")}</p>}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-sm tabular-nums text-muted-foreground">{t("count", { n: at + 1, total: steps.length })}</span>
          <span className="ml-auto flex gap-2">
            {at > 0 && <Button type="button" variant="outline" size="sm" onClick={() => setAt((i) => i - 1)}>{t("back")}</Button>}
            <Button type="button" size="sm" onClick={() => (last ? end() : setAt((i) => i + 1))} id="manual-tour-next">{last ? t("done") : t("next")}</Button>
          </span>
        </div>
      </div>
    </div>
  );
}
