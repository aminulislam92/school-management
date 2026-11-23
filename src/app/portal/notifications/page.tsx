// /portal/notifications — a guardian's or student's own notifications (T14.2): all or unread,
// 30 a page, mark all read, and which groups they get (T14.6).
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { NotificationList } from "@/components/notifications/notification-list";
import { NotificationPrefs } from "@/components/notifications/notification-prefs";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePortal } from "@/server/portal/children";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PortalNotificationsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("notifications");
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: SearchParams }) {
  const p = await requirePortal();
  const sp = await searchParams;
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  return (
    <div className="space-y-8">
      <NotificationList sdb={p.sdb} userId={p.user.id} page={page} unread={sp.unread === "1"} base="/portal/notifications" />
      <NotificationPrefs sdb={p.sdb} userId={p.user.id} panel="portal" />
    </div>
  );
}
