// /admin/transport/routes/[id]/riders — who rides a route this year (T17.2): seats taken and left
// (the vehicle's seats), add a studying student by Student ID from a stop and a day, move a rider
// to another stop, end a ride on a day; T17.4 a message to the riders' families (bell, SMS for
// those who may send SMS) and the recent ones. transport.manage; another school's route isn't found.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FileSpreadsheet, FileText } from "lucide-react";
import { RouteNoticeForm } from "@/components/transport/notice-form";
import { AddRiderForm, RiderRow } from "@/components/transport/riders";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { routeNotices } from "@/server/transport/notices";
import { routeRiders } from "@/server/transport/riders";
import { assignRiderAction, riderAction, sendRouteNoticeAction } from "@/server/transport/transport-actions";

type Params = Promise<{ id: string }>;

export default function RidersPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
      <Riders params={params} />
    </Suspense>
  );
}

async function Riders({ params }: { params: Params }) {
  const user = await requirePermission("transport.manage");
  await connection(); // "today" for the dates
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const data = await routeRiders(sdb, id);
  if (!data) notFound();
  const t = await getTranslations("transport");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const today = toDhakaYmd(new Date());
  const { route, riders, seats, left } = data;
  const notices = await routeNotices(sdb, route.id, { take: 5 });
  const stops = route.stops.map((s) => ({ id: s.id, name: s.name }));
  const day = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

  return (
    <div className="max-w-4xl space-y-6">
      <Link href={`/admin/transport/routes/${route.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{route.name}</Link>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">{t("ridersTitle", { route: route.name })}</h1>
          {riders.length > 0 && (
            <div className="flex gap-2">
              <a href={`/api/export/transport-riders?route=${route.id}&format=pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })} id="riders-pdf"><FileText className="size-4" />{t("list.print")}</a>
              <a href={`/api/export/transport-riders?route=${route.id}`} className={buttonVariants({ variant: "outline", size: "sm" })} id="riders-excel"><FileSpreadsheet className="size-4" />Excel</a>
            </div>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" id="riders-seats">
          {route.vehicle ? t("seatsUsed", { n: riders.length, seats: seats ?? 0, number: route.vehicle.number }) : t("noVehicleForRiders")}
          {route.vehicle && <Badge variant={left === 0 ? "destructive" : "secondary"}>{t("seatsLeft", { n: left })}</Badge>}
        </p>
      </div>
      {route.isActive && route.vehicle && stops.length > 0 ? (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("addRider")}</CardTitle></CardHeader>
          <CardContent>
            <AddRiderForm action={assignRiderAction.bind(null, route.id)} stops={stops} today={today} full={left === 0} />
            <p className="mt-2 text-xs text-muted-foreground">{t("addRiderHint")}</p>
          </CardContent>
        </Card>
      ) : (
        <p className="rounded-md border p-4 text-sm text-muted-foreground" id="riders-cannot">{!route.isActive ? t("routeIsOff") : !route.vehicle ? t("noVehicleForRiders") : t("noStopsForRiders")}</p>
      )}
      <Card>
        <CardHeader><CardTitle className="text-base">{t("ridersNow", { n: riders.length })}</CardTitle></CardHeader>
        <CardContent>
          {riders.length === 0 ? (
            <p className="text-sm text-muted-foreground" id="riders-none">{t("noRiders")}</p>
          ) : (
            <div className="divide-y" id="riders-list">
              {riders.map((r) => (
                <RiderRow key={r.id} action={riderAction.bind(null, r.id)} stops={stops} stopId={r.stopId} today={today}>
                  <Link href={`/admin/students/${r.student.id}`} className="font-medium hover:underline">{bn ? r.student.nameBn : r.student.nameEn}</Link>
                  <span className="block text-xs text-muted-foreground">
                    <span className="font-mono">{r.student.studentCode}</span> · {bn ? r.class.nameBn || r.class.nameEn : r.class.nameEn} — {r.section.name} · {t("roll")} {format.number(r.roll)} · {t("since", { date: day(r.startedOn) })}
                  </span>
                </RiderRow>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      {riders.length > 0 && (
        <Card id="route-notice-card">
          <CardHeader><CardTitle className="text-base">{t("notice.title")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <RouteNoticeForm action={sendRouteNoticeAction.bind(null, route.id)} stops={stops} canSms={can(user.roles, "sms.send")} />
            {notices.length > 0 && (
              <ul className="divide-y border-t text-sm" id="route-notices">
                {notices.map((n) => (
                  <li key={n.id} className="space-y-0.5 py-2">
                    <p className="whitespace-pre-line">{n.body}</p>
                    <p className="text-xs text-muted-foreground">
                      {format.dateTime(n.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })} · {n.stop ? n.stop.name : t("notice.allStops")} · {t("notice.sentLine", { told: n.told, sms: n.smsQueued })}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
