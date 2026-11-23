// /admin/notifications — every notification of the person logged in (T14.2): all or unread, 30 a
// page, mark all read, and which groups they get (T14.6). Their own only (any staff role).
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { NotificationList } from "@/components/notifications/notification-list";
import { NotificationPrefs } from "@/components/notifications/notification-prefs";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requireUser } from "@/server/auth/dal";
import { STAFF_ROLES } from "@/server/auth/permissions";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function NotificationsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("notifications");
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser([...STAFF_ROLES]);
  const { sdb } = await getSchoolDb();
  const sp = await searchParams;
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  return (
    <div className="space-y-8">
      <NotificationList sdb={sdb} userId={user.id} page={page} unread={sp.unread === "1"} base="/admin/notifications" />
      <NotificationPrefs sdb={sdb} userId={user.id} panel="staff" />
    </div>
  );
}
