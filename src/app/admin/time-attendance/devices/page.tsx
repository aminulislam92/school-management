// /admin/time-attendance/devices — the school's ZKTeco machines (T23.2): online or not, when last
// heard, their counts; add one; change one; how to set a machine up to call us.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listDevices } from "@/server/time-attendance/devices";
import { saveDeviceAction } from "@/server/time-attendance/devices-actions";
import { resendAllAction, syncDeviceAction } from "@/server/time-attendance/people-actions";
import { Button } from "@/components/ui/button";
import { DeviceForm } from "./device-form";

export default async function DevicesPage() {
  const t = await getTranslations("timeAttendance.devices");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
        <Devices />
      </Suspense>
    </div>
  );
}

async function Devices() {
  await requirePermission("timeAttendance.setup");
  await connection(); // online or not depends on now
  const t = await getTranslations("timeAttendance.devices");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  const devices = await listDevices(sdb, new Date());
  const host = process.env.ROOT_DOMAIN ?? "localhost";
  return (
    <div className="max-w-3xl space-y-6">
      {devices.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
      {devices.map((d) => (
        <Card key={d.id} data-device={d.serial}>
          <CardHeader className="flex flex-row flex-wrap items-center gap-2 space-y-0">
            <CardTitle className="text-base">{d.name}</CardTitle>
            <Badge variant={d.online ? "secondary" : "outline"} className={d.online ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-50" : ""}>{t(d.online ? "online" : "offline")}</Badge>
            {!d.isActive && <Badge variant="outline">{t("off")}</Badge>}
            <span className="font-mono text-xs text-muted-foreground">{d.serial}</span>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              {d.lastSeenAt ? t("lastSeen", { at: format.dateTime(d.lastSeenAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) }) : t("neverSeen")}
              {d.lastIp ? ` · ${d.lastIp}` : ""}
            </p>
            {(d.userCount !== null || d.fpCount !== null || d.faceCount !== null) && (
              <p>{t("counts", { users: d.userCount ?? 0, fps: d.fpCount ?? 0, faces: d.faceCount ?? 0 })}</p>
            )}
            <p>{t("sent", { n: d.sent })}{d.waiting > 0 ? ` · ${t("waiting", { n: d.waiting })}` : ""}</p>
            {d.isActive && (
              <div className="flex flex-wrap gap-2">
                <form action={syncDeviceAction.bind(null, d.id)}>
                  <Button type="submit" size="sm" variant="outline">{t("syncNow")}</Button>
                </form>
                <form action={resendAllAction.bind(null, d.id)}>
                  <Button type="submit" size="sm" variant="ghost" title={t("resendHint")}>{t("resend")}</Button>
                </form>
              </div>
            )}
            <details>
              <summary className="cursor-pointer text-sm text-primary">{t("edit")}</summary>
              <div className="pt-3">
                <DeviceForm action={saveDeviceAction.bind(null, d.id)} saved={{ serial: d.serial, name: d.name, audience: d.audience, isActive: d.isActive }} />
              </div>
            </details>
          </CardContent>
        </Card>
      ))}
      <Card id="add-device">
        <CardHeader><CardTitle className="text-base">{t("add")}</CardTitle></CardHeader>
        <CardContent>
          <DeviceForm action={saveDeviceAction.bind(null, null)} saved={null} />
        </CardContent>
      </Card>
      <Card id="device-setup">
        <CardHeader><CardTitle className="text-base">{t("setupTitle")}</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>{t("setupIntro")}</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>{t("setup1")}</li>
            <li>{t("setup2", { host })}</li>
            <li>{t("setup3")}</li>
            <li>{t("setup4")}</li>
          </ol>
          <p className="text-muted-foreground">{t("setupNote")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
