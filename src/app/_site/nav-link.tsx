"use client";

// One link of the public site's menu. A link to a part of a page ("/#site-messages",
// "#site-contact") scrolls there itself when that page is already open: a plain link to the same
// address does nothing the second time (the address doesn't change), so "বাণী" seemed broken after
// scrolling away. Any link also closes the phone menu it sits in.
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, className, current, children }: { href: string; className: string; current?: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const hash = href.indexOf("#");
  const page = hash < 0 ? href : href.slice(0, hash) || pathname;
  const target = hash < 0 ? null : href.slice(hash + 1);

  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={className}
      onClick={(e) => {
        e.currentTarget.closest("details")?.removeAttribute("open");
        if (!target || page !== pathname) return;
        const el = document.getElementById(target);
        if (!el) return;
        e.preventDefault();
        el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
        history.replaceState(history.state, "", `${pathname}#${target}`);
      }}
    >
      {children}
    </Link>
  );
}
