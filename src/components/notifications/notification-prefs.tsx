// The switches under one's notification list (T14.6): the page has checked who it is.
import type { SchoolDb } from "@/server/db/school-db";
import { saveNotificationPrefsAction } from "@/server/notifications/notification-actions";
import { offGroups, PORTAL_GROUPS, STAFF_GROUPS } from "@/server/notifications/notification-kinds";
import { NotificationPrefsForm } from "./notification-prefs-form";

export async function NotificationPrefs({ sdb, userId, panel }: { sdb: SchoolDb; userId: number; panel: "staff" | "portal" }) {
  const me = await sdb.user.findFirst({ where: { id: userId }, select: { notificationsOff: true } });
  const off = offGroups(me?.notificationsOff);
  const groups = (panel === "portal" ? PORTAL_GROUPS : STAFF_GROUPS).map((key) => ({ key, on: !off.includes(key) }));
  return <NotificationPrefsForm action={saveNotificationPrefsAction} panel={panel} groups={groups} />;
}
