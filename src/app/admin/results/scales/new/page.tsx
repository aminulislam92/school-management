// /admin/results/scales/new — a new grade scale, starting from the Bangladesh 5.00 bands.
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { saveScaleAction } from "@/server/results/scale-actions";
import { BD_GRADE_SCALE } from "@/server/school-defaults";
import { ScaleForm } from "../scale-form";

export default async function NewScalePage() {
  const t = await getTranslations("gradeScales");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("newTitle")}</h1>
      <Suspense fallback={<Skeleton className="h-96 max-w-2xl" />}>
        <NewScale />
      </Suspense>
    </div>
  );
}

async function NewScale() {
  await requirePermission("result.process");
  return (
    <Card className="max-w-2xl">
      <CardContent className="pt-6">
        <ScaleForm
          action={saveScaleAction.bind(null, null)}
          initial={{ name: "", level: "", isDefault: false, commentOnly: false, bands: BD_GRADE_SCALE.items.map((i) => ({ letter: i.letter, minPercent: Number(i.minPercent), point: Number(i.point) })) }}
        />
      </CardContent>
    </Card>
  );
}
