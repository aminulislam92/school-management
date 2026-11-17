// /admin/results/scales/7 — change a grade scale. Results already processed keep their grades
// (they are snapshots) until the class is processed again; the page says how many classes use it.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TriangleAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveScaleAction } from "@/server/results/scale-actions";
import { getScale } from "@/server/results/scales";
import { ScaleForm } from "../scale-form";

type Params = Promise<{ id: string }>;

export default async function EditScalePage({ params }: { params: Params }) {
  const t = await getTranslations("gradeScales");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("editTitle")}</h1>
      <Suspense fallback={<Skeleton className="h-96 max-w-2xl" />}>
        <EditScale params={params} />
      </Suspense>
    </div>
  );
}

async function EditScale({ params }: { params: Params }) {
  await requirePermission("result.process");
  const t = await getTranslations("gradeScales");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const s = Number.isInteger(id) && id > 0 ? await getScale(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!s) notFound();
  return (
    <div className="max-w-2xl space-y-4">
      {s.used > 0 && (
        <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300" id="scale-used-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {t("usedWarning", { n: s.used })}
        </p>
      )}
      <Card>
        <CardContent className="pt-6">
          <ScaleForm
            action={saveScaleAction.bind(null, s.id)}
            initial={{ name: s.name, level: s.level ?? "", isDefault: s.isDefault, commentOnly: s.bands.length === 0, bands: s.bands.map((b) => ({ letter: b.letter, minPercent: b.minPercent, point: b.point })) }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
