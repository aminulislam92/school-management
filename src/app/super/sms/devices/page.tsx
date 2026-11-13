// /super/sms/devices — the platform's gateway phones and SIMs (SUPER_ADMIN, T5.7): today's
// room, what each SIM sent ("142 / 190" parts), phones online or not, SIMs resting after
// failures (put back by hand), and the alert number for offline / resting warnings.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowLeft, Power, RotateCcw, Smartphone } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { checkGatewayAction, removeDeviceAction, removeSimAction, resumeSimAction, runQueueNowAction, saveAlertPhoneAction, saveDeviceAction, saveSimAction, setDeviceActiveAction, setSimActiveAction, testSimAction } from "@/server/super/sms-device-actions";
import { devicesOverview } from "@/server/super/sms-devices";
import { AlertPhoneForm, DeviceForm, GatewayCheck, RemoveButton, SimForm, SimTest } from "./device-forms";

export default async function DevicesPage() {
  const t = await getTranslations("smsDevices");
  return (
    <div className="space-y-6">
      <Link href="/super/sms" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-5xl" />}>
        <Devices />
      </Suspense>
    </div>
  );
}

async function Devices() {
  await requirePermission("super.manage");
  const t = await getTranslations("smsDevices");
  const format = await getFormatter();
  await connection();
  const now = new Date();
  const o = await devicesOverview(now);
  const n = (x: number) => format.number(x);
  const when = (d: Date | null) => (d ? format.relativeTime(d, now) : t("never"));

  return (
    <div className="max-w-5xl space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" id="device-tiles">
        {[
          { k: "room", v: n(o.roomToday) },
          { k: "sent", v: n(o.sentToday) },
          { k: "offline", v: n(o.offline), bad: o.offline > 0 },
          { k: "resting", v: n(o.resting), bad: o.resting > 0 },
        ].map((x) => (
          <div key={x.k} className="rounded-lg border p-3" data-tile={x.k}>
            <div className="text-xs text-muted-foreground">{t(`tiles.${x.k}`)}</div>
            <div className={cn("text-xl font-semibold tabular-nums", x.bad && "text-destructive")}>{x.v}</div>
          </div>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("check.title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("check.intro")}</p>
        </CardHeader>
        <CardContent>
          <GatewayCheck check={checkGatewayAction} runNow={runQueueNowAction} knownIds={o.devices.filter((d) => d.isActive).map((d) => d.externalId)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("alertsTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("alertsHint")}</p>
        </CardHeader>
        <CardContent>
          <AlertPhoneForm action={saveAlertPhoneAction} saved={o.alertPhone} />
        </CardContent>
      </Card>

      {o.devices.map((d) => (
        <Card key={d.id} data-device={d.externalId} className={cn(!d.isActive && "opacity-60")}>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Smartphone className="size-4" />
                {d.name}
                {!d.isActive ? <Badge variant="secondary">{t("off")}</Badge> : d.online ? <Badge>{t("online")}</Badge> : d.lastSeenAt ? <Badge variant="destructive">{t("offline")}</Badge> : <Badge variant="outline">{t("notYet")}</Badge>}
              </CardTitle>
              <div className="flex flex-wrap items-center gap-1">
                <form action={setDeviceActiveAction.bind(null, d.id, !d.isActive)}>
                  <Button type="submit" size="sm" variant="ghost">
                    <Power className="size-3.5" />
                    {d.isActive ? t("turnOff") : t("turnOn")}
                  </Button>
                </form>
                <RemoveButton action={removeDeviceAction.bind(null, d.id)} what="phone" id={`remove-device-${d.id}`} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              <span className="font-mono">{d.externalId}</span> · {t("lastSeen", { when: when(d.lastSeenAt) })}
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {([1, 2] as const).map((slot) => {
              const s = d.sims.find((x) => x.slot === slot);
              return (
                <div key={slot} className="rounded-md border p-3" data-sim={`${d.externalId}:${slot}`}>
                  {s ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                        <span className="font-medium">{t("slot", { slot })} · {s.phone}</span>
                        <span className="text-muted-foreground">{t(`operators.${s.operator}`)}</span>
                        <span className={cn("tabular-nums", s.partsToday + s.held >= s.dailyLimit && "text-amber-700 dark:text-amber-400")} data-usage>
                          {t("usage", { used: s.partsToday, limit: s.dailyLimit })}
                          {s.held > 0 && ` (+${n(s.held)} ${t("held")})`}
                        </span>
                        {s.failedToday > 0 && <span className="text-destructive">{t("failedToday", { n: s.failedToday })}</span>}
                        {!s.isActive ? <Badge variant="secondary">{t("off")}</Badge> : s.resting ? <Badge variant="destructive">{t("restingUntil", { time: format.dateTime(s.pausedUntil!, { timeStyle: "short", timeZone: "Asia/Dhaka" }) })}</Badge> : null}
                        <span className="ml-auto flex gap-1">
                          {s.resting && (
                            <form action={resumeSimAction.bind(null, s.id)}>
                              <Button type="submit" size="sm" variant="outline">
                                <RotateCcw className="size-3.5" />
                                {t("resume")}
                              </Button>
                            </form>
                          )}
                          <form action={setSimActiveAction.bind(null, s.id, !s.isActive)}>
                            <Button type="submit" size="sm" variant="ghost">
                              <Power className="size-3.5" />
                              {s.isActive ? t("turnOff") : t("turnOn")}
                            </Button>
                          </form>
                          <RemoveButton action={removeSimAction.bind(null, s.id)} what="sim" id={`remove-sim-${d.id}-${slot}`} />
                        </span>
                      </div>
                      {s.isActive && d.isActive && <SimTest action={testSimAction.bind(null, s.id)} id={`test-${d.id}-${slot}`} />}
                      <details>
                        <summary className="cursor-pointer text-xs text-muted-foreground">{t("editSim")}</summary>
                        <div className="pt-3">
                          <SimForm action={saveSimAction.bind(null, d.id)} slot={slot} saved={s} id={`sim-${d.id}-${slot}`} />
                        </div>
                      </details>
                    </div>
                  ) : (
                    <details>
                      <summary className="cursor-pointer text-sm text-muted-foreground">{t("addSim", { slot })}</summary>
                      <div className="pt-3">
                        <SimForm action={saveSimAction.bind(null, d.id)} slot={slot} id={`sim-${d.id}-${slot}`} />
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
            {d.sims.length === 0 && (
              <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                <AlertTriangle className="size-3.5" />
                {t("noSims")}
              </p>
            )}
            <details>
              <summary className="cursor-pointer text-xs text-muted-foreground">{t("editPhone")}</summary>
              <div className="pt-3">
                <DeviceForm action={saveDeviceAction.bind(null, d.id)} saved={{ name: d.name, externalId: d.externalId }} id={`device-${d.id}`} />
              </div>
            </details>
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("addPhoneTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("addPhoneHint")}</p>
        </CardHeader>
        <CardContent>
          <DeviceForm action={saveDeviceAction.bind(null, null)} id="device-new" />
        </CardContent>
      </Card>
    </div>
  );
}
