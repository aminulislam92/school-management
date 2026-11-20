import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveLeaveTypeAction } from "@/server/staff/leave-actions";
import { listLeaveTypes } from "@/server/staff/leave";
import { LeaveTypeForm } from "../../leave-type-form";

type Params = Promise<{ id: string }>;

export default async function EditLeaveTypePage({ params }: { params: Params }) {
  const t = await getTranslations("leave");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("editType")}</h1>
      <Suspense fallback={<Skeleton className="h-72 max-w-md" />}>
        <EditLeaveType params={params} />
      </Suspense>
    </div>
  );
}

async function EditLeaveType({ params }: { params: Params }) {
  await requirePermission("leave.approve");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const row = Number.isInteger(id) && id > 0 ? (await listLeaveTypes(sdb)).find((r) => r.id === id) : null;
  if (!row) notFound();
  const t = await getTranslations("leave");
  return (
    <Card className="max-w-md">
      <CardContent className="pt-6">
        <LeaveTypeForm
          action={saveLeaveTypeAction.bind(null, row.id)}
          initial={{ nameBn: row.nameBn, nameEn: row.nameEn, daysPerYear: row.daysPerYear === null ? "" : String(row.daysPerYear), sortOrder: String(row.sortOrder), prorateFirstYear: row.prorateFirstYear ? "on" : "" }}
          cancelHref="/admin/leave/types"
          submitLabel={t("save")}
        />
      </CardContent>
    </Card>
  );
}
