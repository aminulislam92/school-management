// /admin/transport/vehicles — the school's vehicles (T17.1): number, kind, seats, driver, the routes
// it runs, and its papers (the worst: ended / ending within 30 days). transport.manage.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listVehicles } from "@/server/transport/transport";
import { worstPaper } from "@/server/transport/transport-schema";

export default function VehiclesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full max-w-4xl" />}>
      <Vehicles />
    </Suspense>
  );
}

async function Vehicles() {
  await requirePermission("transport.manage");
  await connection(); // "today" for the papers
  const t = await getTranslations("transport");
  const { sdb } = await getSchoolDb();
  const today = toDhakaYmd(new Date());
  const vehicles = await listVehicles(sdb);
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("vehiclesTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("vehiclesHint")}</p>
        </div>
        <Link href="/admin/transport/vehicles/new" className={buttonVariants({ size: "sm" })} id="vehicle-new"><Plus className="size-4" />{t("addVehicle")}</Link>
      </div>
      {vehicles.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="vehicles-none">{t("noVehicles")}</p>
      ) : (
        <div className="divide-y rounded-md border" id="vehicles-list">
          {vehicles.map((v) => {
            const papers = worstPaper(v, today);
            return (
              <Link key={v.id} href={`/admin/transport/vehicles/${v.id}`} className={cn("block space-y-1 px-4 py-3 text-sm hover:bg-muted/50", !v.isActive && "opacity-60")} data-vehicle={v.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{v.number}</span>
                  <span className="text-muted-foreground">{t(`kinds.${v.kind}`)} · {t("seatsN", { n: v.seats })}</span>
                  {!v.isActive && <Badge variant="outline">{t("off")}</Badge>}
                  {papers === "expired" && <Badge variant="destructive" data-papers="expired">{t("papers.expired")}</Badge>}
                  {papers === "soon" && <Badge data-papers="soon">{t("papers.soon")}</Badge>}
                </div>
                <p className="text-muted-foreground">
                  {[v.driverName ? t("driverLine", { name: v.driverName, phone: v.driverPhone ?? "" }) : t("noDriver"), v.routes.length ? v.routes.map((r) => r.name).join(", ") : t("noRoutesForVehicle")].join(" · ")}
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
