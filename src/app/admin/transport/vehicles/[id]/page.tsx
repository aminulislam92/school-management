// /admin/transport/vehicles/[id] — change a vehicle or switch it off (T17.1); the routes it runs.
// transport.manage; another school's vehicle isn't found.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { VehicleForm } from "@/components/transport/forms";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { getVehicle } from "@/server/transport/transport";
import { saveVehicleAction } from "@/server/transport/transport-actions";
import { VEHICLE_PAPERS } from "@/server/transport/transport-schema";

type Params = Promise<{ id: string }>;

export default function VehiclePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
      <Vehicle params={params} />
    </Suspense>
  );
}

async function Vehicle({ params }: { params: Params }) {
  await requirePermission("transport.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const v = await getVehicle(sdb, id);
  if (!v) notFound();
  const t = await getTranslations("transport");
  const routes = await sdb.transportRoute.findMany({ where: { vehicleId: v.id }, orderBy: { name: "asc" }, select: { id: true, name: true, isActive: true } });
  const saved: Record<string, string> = {
    number: v.number, kind: v.kind, seats: String(v.seats), driverName: v.driverName ?? "", driverPhone: v.driverPhone ?? "", helperName: v.helperName ?? "", helperPhone: v.helperPhone ?? "",
    notes: v.notes ?? "", isActive: v.isActive ? "on" : "", ...Object.fromEntries(VEHICLE_PAPERS.map((p) => [p, v[p] ?? ""])),
  };
  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/transport/vehicles" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{v.number}</h1>
        <p className="text-sm text-muted-foreground">
          {routes.length ? (
            <>
              {t("runsRoutes")}{" "}
              {routes.map((r, i) => (
                <span key={r.id}>{i > 0 && ", "}<Link href={`/admin/transport/routes/${r.id}`} className="underline">{r.name}</Link></span>
              ))}
            </>
          ) : t("noRoutesForVehicle")}
        </p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <VehicleForm action={saveVehicleAction} id={v.id} saved={saved} />
        </CardContent>
      </Card>
    </div>
  );
}
