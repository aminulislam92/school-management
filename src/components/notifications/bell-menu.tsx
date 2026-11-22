"use client";

// The bell in the header (T14.2): the unread count on it (৯+ above nine; a small dot when only
// work waits), and a menu: what waits for this person (T14.5), then the newest notifications — a
// click marks it read and opens its page — "mark all read" and "see all".
// Asks the server again every minute while the page is in front (not in a hidden tab), when the
// tab comes back, and after marking.
import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Bell, CheckCheck, ClipboardList } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { markNotificationsReadAction } from "@/server/notifications/notification-actions";
import type { BellView } from "@/server/notifications/render";

const EVERY = 60_000;

export function BellMenu({ initial, listHref }: { initial: BellView; listHref: string }) {
  const t = useTranslations("notifications");
  const format = useFormatter();
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [, startTransition] = useTransition();

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) setView((await res.json()) as BellView);
    } catch {
      /* offline for a moment: keep what is shown */
    }
    setNow(Date.now());
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const id = window.setInterval(tick, EVERY);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  const open = (row: BellView["rows"][number]) => {
    startTransition(async () => {
      if (!row.read) {
        setView((v) => ({ ...v, unread: Math.max(0, v.unread - 1), rows: v.rows.map((r) => (r.id === row.id ? { ...r, read: true } : r)) }));
        await markNotificationsReadAction([row.id]);
      }
      if (row.link) router.push(row.link);
    });
  };
  const readAll = () => {
    startTransition(async () => {
      setView((v) => ({ ...v, unread: 0, rows: v.rows.map((r) => ({ ...r, read: true })) }));
      await markNotificationsReadAction("all");
      void refresh();
    });
  };
  const count = view.unread > 9 ? `${format.number(9)}+` : format.number(view.unread);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="relative" aria-label={t("bellLabel", { n: view.unread })} id="notification-bell" />}>
        <Bell className="size-5" />
        {view.unread > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 font-semibold text-white" data-unread={view.unread}>{count}</span>
        ) : view.work.length > 0 ? (
          <span className="absolute top-1 right-1 size-2 rounded-full bg-amber-500" data-work={view.work.length} aria-hidden />
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between gap-2 px-3 py-2">
            <span className="font-medium">{t("title")}</span>
            {view.unread > 0 && (
              <button type="button" onClick={readAll} className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground hover:text-foreground" id="notifications-read-all">
                <CheckCheck className="size-3.5" />{t("readAll")}
              </button>
            )}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator className="my-0" />
        {view.work.length > 0 && (
          // T14.5: what waits for you — counted fresh, gone when done
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">{t("workTitle")}</DropdownMenuLabel>
              {view.work.map((w) => (
                <DropdownMenuItem key={w.key} render={<Link href={w.link} />} className="gap-2 rounded-none px-3 py-1.5 text-sm" data-work-item={w.key}>
                  <ClipboardList className="size-4 shrink-0 text-amber-600" />
                  <span className="whitespace-normal">{w.text}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="my-0" />
          </>
        )}
        <div className="max-h-96 overflow-y-auto">
          {view.rows.length === 0 && view.work.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground" id="notifications-empty">{t("empty")}</p>
          ) : (
            view.rows.map((r) => (
              <DropdownMenuItem key={r.id} onClick={() => open(r)} className={cn("flex-col items-start gap-0.5 rounded-none px-3 py-2", !r.read && "bg-primary/5")} data-notification={r.id} data-read={r.read}>
                <span className="flex w-full items-start gap-2 text-sm whitespace-normal">
                  {!r.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden />}
                  <span className={cn(!r.read && "font-medium")}>{r.text}</span>
                </span>
                {/* "৫ মিনিট আগে": the server's and the browser's clocks may differ by a moment */}
                <span className="pl-4 text-xs text-muted-foreground" suppressHydrationWarning>{format.relativeTime(new Date(r.at), now)}</span>
              </DropdownMenuItem>
            ))
          )}
        </div>
        <DropdownMenuSeparator className="my-0" />
        <DropdownMenuItem render={<Link href={listHref} />} className="justify-center rounded-none py-2 text-sm" id="notifications-all">{t("seeAll")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
