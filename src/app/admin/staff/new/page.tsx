import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { createStaffAction } from "@/server/staff/staff-actions";
import { StaffForm } from "../_components/staff-form";

export default function NewStaffPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
        <NewStaff />
      </Suspense>
    </div>
  );
}

async function NewStaff() {
  await requirePermission("staff.manage");
  const t = await getTranslations("staffPage");
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/staff" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("newTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("newHint")}</p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <StaffForm action={createStaffAction} submitLabel={t("create")} anotherLabel={t("createAnother")} />
        </CardContent>
      </Card>
    </div>
  );
}
