// /portal/transport — the chosen child's bus (T17.4): the route, their stop and its times, every
// stop in order (theirs marked), when the bus leaves, the vehicle, the driver's and helper's names
// and phones (tap to call), and the route's recent messages. Only with the transport module.
import { Suspense } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Bus, MapPin, Megaphone, Phone } from "lucide-react";
import { cn } from "cn";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePortal } from "@/server/portal/children";
import { familyRide } from "@/server/transport/portal";
import { NoChild } from "../_components/no-child";

export default function PortalTransportPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Transport />
    </Suspense>
  );
}

function Call({ name, phone, role }: { name: string | null; phone: string | null; role: string }) {
  if (!name && !phone) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span><span className="text-muted-foreground">{role}:</span> {name ?? "—"}</span>
      {phone && <a href={`tel:${phone}`} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-sm hover:bg-muted/50"><Phone className="size-4" />{phone}</a>}
    </div>
  );
}

async function Transport() {
  const p = await requirePortal("transport");
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portal.transport");
  const tk = await getTranslations("transport.kinds");
  const format = await getFormatter();
  const ride = p.child.enrollmentId ? await familyRide(p.sdb, p.child.enrollmentId) : null;
  if (!ride) return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="portal-transport-none">{t("none")}</p>
    </div>
  );
  const { route } = ride;
  const mine = route.stops.find((s) => s.id === ride.stopId);
  const v = route.vehicle;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <Card id="portal-ride">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Bus className="size-4" />{route.name}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="flex items-center gap-2"><MapPin className="size-4 text-muted-foreground" />{t("stop")}: <b>{mine?.name ?? "—"}</b></p>
          {mine && (mine.morningTime || mine.afternoonTime) && <p>{t("stopTimes", { morning: mine.morningTime ?? "—", afternoon: mine.afternoonTime ?? "—" })}</p>}
          {(route.morningStart || route.afternoonStart) && <p className="text-muted-foreground">{t("leaves", { morning: route.morningStart ?? "—", afternoon: route.afternoonStart ?? "—" })}</p>}
          {v ? (
            <div className="space-y-2 border-t pt-2">
              <p>{t("vehicle")}: <b>{v.number}</b> ({tk(v.kind)})</p>
              <Call role={t("driver")} name={v.driverName} phone={v.driverPhone} />
              <Call role={t("helper")} name={v.helperName} phone={v.helperPhone} />
            </div>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{t("stopsTitle")}</CardTitle></CardHeader>
        <CardContent>
          <ol className="space-y-1 text-sm" id="portal-stops">
            {route.stops.map((s, i) => (
              <li key={s.id} className={cn("flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-1", s.id === ride.stopId && "bg-primary/10 font-medium")} data-mine={s.id === ride.stopId ? "1" : undefined}>
                <span>{format.number(i + 1)}. {s.name}</span>
                <span className="text-muted-foreground">{[s.morningTime, s.afternoonTime].filter(Boolean).join(" / ")}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      {ride.notices.length > 0 && (
        <Card id="portal-transport-notices">
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Megaphone className="size-4" />{t("notices")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {ride.notices.map((n) => (
                <li key={n.id} className="py-2">
                  <p className="whitespace-pre-line">{n.body}</p>
                  <p className="text-xs text-muted-foreground">{format.dateTime(n.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}{n.stop ? ` · ${n.stop.name}` : ""}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
