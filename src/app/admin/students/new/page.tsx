import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { admissionOptions, studentLimit } from "@/server/students/admission";
import { AdmissionForm } from "./admission-form";

export default async function NewStudentPage() {
  const t = await getTranslations("admissionForm");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[48rem] w-full max-w-4xl" />}>
        <Admission />
      </Suspense>
    </div>
  );
}

async function Admission() {
  await requirePermission("student.write");
  await connection(); // today's date and the current plan
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("admissionForm");
  const [options, limit] = await Promise.all([admissionOptions(sdb), studentLimit(sdb)]);

  if (options.sections.length === 0) return <p className="text-muted-foreground">{t("setupFirst")}</p>;
  const full = limit.max !== null && limit.active >= limit.max;
  return (
    <div className="space-y-4">
      {limit.max !== null && (
        <p className={full ? "rounded-md bg-destructive/10 p-3 text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {t(full ? "planFull" : "planUsage", { active: limit.active, max: limit.max, plan: limit.plan ?? "" })}
        </p>
      )}
      {!full && <AdmissionForm options={options} today={toDhakaYmd(new Date())} />}
    </div>
  );
}
