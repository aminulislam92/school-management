// /admin/transport/routes — the school's routes (T17.1): name, vehicle (seats), morning and
// afternoon start, the stops in order; switched-off routes last. transport.manage.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { ridersCount } from "@/server/transport/riders";
import { listRoutes } from "@/server/transport/transport";

export default function RoutesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full max-w-4xl" />}>
      <Routes />
    </Suspense>
  );
}

async function Routes() {
  await requirePermission("transport.manage");
  const t = await getTranslations("transport");
  const { sdb } = await getSchoolDb();
  const [routes, riding] = await Promise.all([listRoutes(sdb), ridersCount(sdb)]);
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("routesTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("routesHint")}</p>
        </div>
        <Link href="/admin/transport/routes/new" className={buttonVariants({ size: "sm" })} id="route-new"><Plus className="size-4" />{t("addRoute")}</Link>
      </div>
      {routes.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="routes-none">{t("noRoutes")}</p>
      ) : (
        <div className="divide-y rounded-md border" id="routes-list">
          {routes.map((r) => (
            <Link key={r.id} href={`/admin/transport/routes/${r.id}`} className={cn("block space-y-1 px-4 py-3 text-sm hover:bg-muted/50", !r.isActive && "opacity-60")} data-route={r.id}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{r.name}</span>
                {!r.isActive && <Badge variant="outline">{t("off")}</Badge>}
                <span className="text-muted-foreground">{r.vehicle ? t("vehicleLine", { number: r.vehicle.number, seats: r.vehicle.seats }) : t("noVehicle")}</span>
                <Badge variant="secondary" data-riders={riding.get(r.id) ?? 0}>{t("ridersN", { n: riding.get(r.id) ?? 0 })}</Badge>
                {(r.morningStart || r.afternoonStart) && <span className="text-muted-foreground">· {t("startLine", { morning: r.morningStart ?? "—", afternoon: r.afternoonStart ?? "—" })}</span>}
              </div>
              <p className="text-muted-foreground">{r.stops.length ? `${t("stopsCount", { n: r.stops.length })}: ${r.stops.map((s) => s.name).join(" → ")}` : t("noStops")}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
