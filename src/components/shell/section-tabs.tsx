"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";

export type SectionTab = { href: string; label: string };

/**
 * Tabs under a menu item (Settings, Academic setup ...). A tab is active on its page and pages
 * below it — except the hrefs in `exact`, active only on that page (a tab whose siblings live under it).
 */
export function SectionTabs({ tabs, label, exact = [] }: { tabs: SectionTab[]; label: string; exact?: string[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => {
        const active = pathname === tab.href || (!exact.includes(tab.href) && pathname.startsWith(`${tab.href}/`));
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap",
              active ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
