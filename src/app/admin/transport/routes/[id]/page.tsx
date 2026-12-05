// /admin/transport/routes/[id] — change a route and its stops, or switch it off (T17.1).
// transport.manage; another school's route isn't found.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { RouteForm } from "@/components/transport/forms";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { getRoute, vehicleChoices } from "@/server/transport/transport";
import { saveRouteAction } from "@/server/transport/transport-actions";
import { stopsText } from "@/server/transport/transport-schema";

type Params = Promise<{ id: string }>;
type Search = Promise<{ new?: string }>;

export default function RoutePage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
      <Route params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Route({ params, searchParams }: { params: Params; searchParams: Search }) {
  await requirePermission("transport.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const r = await getRoute(sdb, id);
  if (!r) notFound();
  const t = await getTranslations("transport");
  const made = (await searchParams).new === "1";
  const riders = await sdb.transportAssignment.count({ where: { routeId: r.id, status: "ACTIVE" } });
  const vehicles = (await vehicleChoices(sdb, r.vehicleId)).map((v) => ({ id: v.id, label: t("vehicleLine", { number: v.number, seats: v.seats }) }));
  const saved = {
    name: r.name, vehicleId: r.vehicleId ? String(r.vehicleId) : "", morningStart: r.morningStart ?? "", afternoonStart: r.afternoonStart ?? "",
    notes: r.notes ?? "", stops: stopsText(r.stops), isActive: r.isActive ? "on" : "",
  };
  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/transport/routes" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{r.name}</h1>
        <Link href={`/admin/transport/routes/${r.id}/riders`} className={buttonVariants({ variant: "outline", size: "sm" }) + " mt-2"} id="route-riders-link">{t("ridersLink", { n: riders })}</Link>
        {made && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="route-made">{t("routeMade")}</p>}
      </div>
      <Card>
        <CardContent className="pt-6">
          <RouteForm action={saveRouteAction} id={r.id} saved={saved} vehicles={vehicles} />
        </CardContent>
      </Card>
    </div>
  );
}
