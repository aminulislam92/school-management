"use client";

// The school website's menu on phones and tablets: "☰ মেনু" opens a drawer from the left over the
// page (it doesn't push the page down any more) — the school's logo and name, the menu with icons
// (the page you are on marked), the guardian login, and the school's "important links" (the
// side column that wide screens show), folded. ✕, a tap outside, Esc, a swipe to the left or the
// phone's Back button close it; a link closes it and opens its page (the drawer's own history step
// goes first, so Back doesn't land on the same page twice). Without JavaScript the old menu
// still opens under the bar (the <details> below).
import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarOff,
  Building2, ChevronDown, ExternalLink, Home, Images, LogIn, Megaphone, Menu, MessageSquareQuote, Phone, School, UserRoundPen, Users, X,
} from "lucide-react";

export type MenuItem = { key: string; href: string; label: string };
export type MenuLink = { id: string; href: string; label: string; external: boolean };

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  home: Home, messages: MessageSquareQuote, notices: Megaphone, admission: UserRoundPen, committee: Users,
  teachers: School, facilities: Building2, gallery: Images, holidays: CalendarOff, contact: Phone,
};

export function SiteMenu({ items, active, school, links, labels, children }: {
  items: MenuItem[]; active?: string; school: { name: string; logo: string | null }; links: MenuLink[];
  labels: { menu: string; close: string; important: string; guardianLogin: string; drawer: string };
  children: React.ReactNode; // the menu as links, for the browser without JavaScript
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const pushed = useRef(false); // our own history step for the open drawer
  const touch = useRef<number | null>(null);
  const next = useRef<string | null>(null); // a page to open once our history step is gone

  const close = useCallback(() => {
    if (!dialog.current?.open) return;
    if (pushed.current) {
      pushed.current = false;
      window.history.back(); // popstate below closes it
    } else dialog.current.close();
  }, []);

  const open = () => {
    const d = dialog.current;
    if (!d || d.open) return;
    window.history.pushState(null, "", window.location.href);
    pushed.current = true;
    d.showModal();
  };

  // the phone's Back button (or our own history.back) closes it
  useEffect(() => {
    const onPop = () => {
      pushed.current = false;
      if (dialog.current?.open) dialog.current.close();
      const to = next.current;
      next.current = null;
      if (to) router.push(to);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [router]);

  // the page behind doesn't scroll while it is open
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const lock = () => { document.documentElement.style.overflow = d.open ? "hidden" : ""; };
    const watch = new MutationObserver(lock);
    watch.observe(d, { attributes: true, attributeFilter: ["open"] });
    return () => { watch.disconnect(); document.documentElement.style.overflow = ""; };
  }, []);

  /** A page of this site: first our history step goes (Back), then the page opens (popstate above) — so Back later doesn't land on the same page twice. */
  const go = (e: React.MouseEvent, href: string) => {
    e.preventDefault();
    const u = new URL(href, window.location.href);
    const to = u.pathname + u.search + u.hash;
    if (pushed.current) {
      next.current = to;
      pushed.current = false;
      window.history.back();
    } else {
      dialog.current?.close();
      router.push(to);
    }
  };

  const row = "flex items-center gap-3 rounded-lg px-3 py-3 text-[1.02rem] font-medium text-[#17212B] hover:bg-[var(--site-tint)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--site-main)]";

  return (
    <>
      <details className="group min-w-0 flex-1 lg:hidden">
        <summary onClick={(e) => { e.preventDefault(); open(); }} aria-haspopup="dialog" id="site-menu-open"
          className="flex h-11 cursor-pointer list-none items-center gap-2 font-medium text-white [&::-webkit-details-marker]:hidden">
          <Menu className="size-5" aria-hidden />
          {labels.menu}
        </summary>
        {children}
      </details>
      <dialog ref={dialog} aria-label={labels.drawer} id="site-menu"
        onCancel={(e) => { e.preventDefault(); close(); }}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { const s = touch.current; touch.current = null; if (s !== null && e.changedTouches[0].clientX - s < -60) close(); }}
        className="m-0 h-dvh max-h-none w-[min(21rem,86vw)] max-w-none overflow-hidden bg-white p-0 text-[#17212B] shadow-2xl backdrop:bg-black/50 open:motion-safe:animate-in open:motion-safe:slide-in-from-left open:motion-safe:duration-200 lg:hidden">
        <div className="flex h-full flex-col">
          <div className="flex items-center gap-3 bg-[var(--site-deep)] px-4 py-4 text-white">
            {school.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the school's own small logo
              <img src={school.logo} alt="" className="size-11 shrink-0 rounded-full bg-white object-contain p-0.5" />
            ) : (
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15 text-lg font-bold" aria-hidden>{[...school.name][0]}</span>
            )}
            <span className="min-w-0 flex-1 font-semibold leading-snug">{school.name}</span>
            <button type="button" onClick={close} aria-label={labels.close} title={labels.close} autoFocus
              className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white">
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <nav aria-label={labels.menu} className="flex-1 overflow-y-auto overscroll-contain px-2 py-3">
            <ul className="space-y-0.5">
              {items.map((i) => {
                const Icon = ICONS[i.key] ?? Home;
                const current = i.key === active;
                return (
                  <li key={i.key}>
                    <a href={i.href} onClick={(e) => go(e, i.href)} aria-current={current ? "page" : undefined}
                      className={`${row} ${current ? "bg-[var(--site-tint)] text-[var(--site-deep)]" : ""}`}>
                      <Icon className={`size-5 shrink-0 ${current ? "text-[var(--site-main)]" : "text-[#56616D]"}`} />
                      {i.label}
                    </a>
                  </li>
                );
              })}
              <li>
                <a href="/login/otp" onClick={(e) => go(e, "/login/otp")} className={row}>
                  <LogIn className="size-5 shrink-0 text-[#56616D]" />
                  {labels.guardianLogin}
                </a>
              </li>
            </ul>
            {links.length > 0 && (
              <details className="group/links mt-3 border-t border-[#E2E6EA] pt-3">
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--site-deep)] hover:bg-[var(--site-tint)] [&::-webkit-details-marker]:hidden">
                  {labels.important}
                  <ChevronDown className="size-4 transition-transform group-open/links:rotate-180" aria-hidden />
                </summary>
                <ul className="mt-1 space-y-0.5">
                  {links.map((l) => (
                    <li key={l.id}>
                      {l.external ? (
                        <a href={l.href} target="_blank" rel="noopener noreferrer" onClick={close} className="flex items-start gap-2 rounded-lg px-3 py-2 text-sm text-[#3E4954] hover:bg-[var(--site-tint)]">
                          <span className="min-w-0 flex-1">{l.label}</span>
                          <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-[#8A96A3]" aria-hidden />
                        </a>
                      ) : (
                        <a href={l.href} onClick={(e) => go(e, l.href)} className="block rounded-lg px-3 py-2 text-sm text-[#3E4954] hover:bg-[var(--site-tint)]">{l.label}</a>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </nav>
        </div>
      </dialog>
    </>
  );
}
