// /admin/transport/vehicles/new — a new vehicle (T17.1): number, kind, seats, driver and helper,
// the papers' last valid days. transport.manage.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { VehicleForm } from "@/components/transport/forms";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { saveVehicleAction } from "@/server/transport/transport-actions";

export default async function NewVehiclePage() {
  const t = await getTranslations("transport");
  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/transport/vehicles" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <h1 className="text-2xl font-semibold">{t("newVehicle")}</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Gate />
      </Suspense>
    </div>
  );
}

async function Gate() {
  await requirePermission("transport.manage");
  return (
    <Card>
      <CardContent className="pt-6">
        <VehicleForm action={saveVehicleAction} saved={{ kind: "BUS" }} />
      </CardContent>
    </Card>
  );
}
