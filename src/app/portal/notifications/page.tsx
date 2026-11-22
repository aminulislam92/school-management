// /portal/notifications — a guardian's or student's own notifications (T14.2): all or unread,
// 30 a page, mark all read.
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { NotificationList } from "@/components/notifications/notification-list";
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
  return <NotificationList sdb={p.sdb} userId={p.user.id} page={page} unread={sp.unread === "1"} base="/portal/notifications" />;
}
