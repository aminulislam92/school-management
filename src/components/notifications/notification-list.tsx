// The full list of one's notifications (T14.2), newest first, 30 a page, all or unread only; a
// row links to its page (opening it marks it read). Shared by /admin/notifications and
// /portal/notifications; the page has checked who it is.
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import type { SchoolDb } from "@/server/db/school-db";
import { listNotifications } from "@/server/notifications/notify";
import { renderRows } from "@/server/notifications/render";
import { ReadAllButton, RowLink } from "./notification-row";

export async function NotificationList({ sdb, userId, page, unread, base }: { sdb: SchoolDb; userId: number; page: number; unread: boolean; base: string }) {
  const t = await getTranslations("notifications");
  const format = await getFormatter();
  const list = await listNotifications(sdb, userId, { page, unread });
  const rows = await renderRows(list.rows);
  const href = (p: { page?: number; unread?: boolean }) => {
    const q = new URLSearchParams();
    if (p.unread ?? unread) q.set("unread", "1");
    if ((p.page ?? 1) > 1) q.set("page", String(p.page));
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };
  const tab = (on: boolean, label: string, to: string) => (
    <Link href={to} aria-current={on ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{label}</Link>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="flex gap-1 rounded-lg border p-0.5" aria-label={t("show")}>
          {tab(!unread, t("all"), href({ unread: false, page: 1 }))}
          {tab(unread, t("unreadOnly"), href({ unread: true, page: 1 }))}
        </nav>
        <ReadAllButton label={t("readAll")} />
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="notifications-empty">{unread ? t("noneUnread") : t("empty")}</p>
      ) : (
        <ul className="divide-y rounded-md border" id="notification-list">
          {rows.map((r) => (
            <li key={r.id} className={cn("px-4 py-3", !r.read && "bg-primary/5")} data-notification={r.id} data-read={r.read}>
              <RowLink id={r.id} link={r.link} read={r.read}>
                <span className="flex items-start gap-2 text-sm">
                  {!r.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden />}
                  <span className={cn(!r.read && "font-medium")}>{r.text}</span>
                </span>
                <span className="block pl-4 text-xs text-muted-foreground">{format.dateTime(new Date(r.at), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</span>
              </RowLink>
            </li>
          ))}
        </ul>
      )}
      {list.pages > 1 && (
        <nav aria-label={t("pages")} className="flex items-center gap-2 text-sm">
          {page > 1 && <Link href={href({ page: page - 1 })} className={buttonVariants({ size: "sm", variant: "outline" })}>{t("prev")}</Link>}
          <span className="text-muted-foreground">{t("page", { page, pages: list.pages })}</span>
          {page < list.pages && <Link href={href({ page: page + 1 })} className={buttonVariants({ size: "sm", variant: "outline" })}>{t("next")}</Link>}
        </nav>
      )}
    </div>
  );
}
