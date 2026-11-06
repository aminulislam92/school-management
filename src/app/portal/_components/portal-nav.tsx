"use client";

// The portal's tabs: a bar at the bottom of a phone (thumb reach), a row under the header on
// larger screens. Tabs not built yet show greyed out.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarCheck, LayoutDashboard, Megaphone, Trophy, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "cn";
import { activeHref } from "@/components/shell/nav-types";

const ICONS: Record<string, LucideIcon> = { home: LayoutDashboard, attendance: CalendarCheck, results: Trophy, fees: Wallet, notices: Megaphone };
export type PortalTab = { key: string; href: string; label: string; ready: boolean };

export function PortalNav({ tabs, soon }: { tabs: PortalTab[]; soon: string }) {
  const pathname = usePathname();
  const active = activeHref(pathname, tabs.filter((t) => t.ready).map((t) => t.href));
  const item = (t: PortalTab, phone: boolean) => {
    const Icon = ICONS[t.key];
    const cls = phone
      ? "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px]"
      : "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm";
    if (!t.ready)
      return (
        <span key={t.key} className={cn(cls, "cursor-not-allowed text-muted-foreground/50")} title={soon} aria-disabled="true">
          <Icon className={phone ? "size-5" : "size-4"} />
          {t.label}
        </span>
      );
    const on = active === t.href;
    return (
      <Link key={t.key} href={t.href} aria-current={on ? "page" : undefined} className={cn(cls, on ? (phone ? "text-primary" : "bg-muted font-medium") : "text-muted-foreground hover:text-foreground")}>
        <Icon className={phone ? "size-5" : "size-4"} />
        {t.label}
      </Link>
    );
  };
  return (
    <>
      <nav className="hidden gap-1 border-b px-4 py-1.5 md:flex" aria-label="portal">{tabs.map((t) => item(t, false))}</nav>
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="portal" id="portal-tabs">
        {tabs.map((t) => item(t, true))}
      </nav>
    </>
  );
}
