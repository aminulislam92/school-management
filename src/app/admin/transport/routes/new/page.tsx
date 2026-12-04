// /admin/transport/routes/new — a new route with its stops (T17.1). transport.manage.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { RouteForm } from "@/components/transport/forms";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { vehicleChoices } from "@/server/transport/transport";
import { saveRouteAction } from "@/server/transport/transport-actions";

export default async function NewRoutePage() {
  const t = await getTranslations("transport");
  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/transport/routes" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <h1 className="text-2xl font-semibold">{t("newRoute")}</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Form />
      </Suspense>
    </div>
  );
}

async function Form() {
  await requirePermission("transport.manage");
  const t = await getTranslations("transport");
  const { sdb } = await getSchoolDb();
  const vehicles = (await vehicleChoices(sdb)).map((v) => ({ id: v.id, label: t("vehicleLine", { number: v.number, seats: v.seats }) }));
  return (
    <Card>
      <CardContent className="pt-6">
        <RouteForm action={saveRouteAction} saved={{}} vehicles={vehicles} />
      </CardContent>
    </Card>
  );
}
