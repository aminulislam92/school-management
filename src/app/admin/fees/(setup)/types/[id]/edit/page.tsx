import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveFeeTypeAction } from "@/server/fees/fee-setup-actions";
import { listFeeTypes } from "@/server/fees/fee-types";
import { FeeTypeForm } from "../../fee-type-form";

type Params = Promise<{ id: string }>;

export default async function EditFeeTypePage({ params }: { params: Params }) {
  const t = await getTranslations("feeTypes");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("editTitle")}</h1>
      <Suspense fallback={<Skeleton className="h-72 max-w-md" />}>
        <EditFeeType params={params} />
      </Suspense>
    </div>
  );
}

async function EditFeeType({ params }: { params: Params }) {
  await requirePermission("fee.setup");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const row = Number.isInteger(id) && id > 0 ? (await listFeeTypes(sdb)).find((r) => r.id === id) : null;
  if (!row) notFound();
  const t = await getTranslations("feeTypes");
  return (
    <Card className="max-w-md">
      <CardContent className="pt-6">
        <FeeTypeForm
          action={saveFeeTypeAction.bind(null, row.id)}
          initial={{ nameBn: row.nameBn, nameEn: row.nameEn, frequency: row.frequency }}
          frequencyLocked={row.used}
          cancelHref="/admin/fees/types"
          submitLabel={t("save")}
        />
      </CardContent>
    </Card>
  );
}
