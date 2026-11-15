// /admin/students/import — bring a school's students in from a list (CSV or Excel). Check first
// (nothing saved, every wrong cell shown), then admit them all. Staff who admit students.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { ImportForm } from "./import-form";

export default async function StudentImportPage() {
  const t = await getTranslations("studentImport");
  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <Link href="/admin/students" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {t("back")}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Import />
      </Suspense>
    </div>
  );
}

async function Import() {
  await requirePermission("student.write");
  const { sdb } = await getSchoolDb();
  const sessions = await sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true, isCurrent: true } });
  return <ImportForm sessions={sessions} />;
}
