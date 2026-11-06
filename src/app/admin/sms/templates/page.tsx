// /admin/sms/templates — the school's own texts for the automatic SMS and the due reminder
// (ADMIN, US-8.2, T5.10), in Bangla and English. Which language goes out: the school's default
// language (general settings).
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { smsTemplates } from "@/server/sms/school-sms";
import { TemplateForm } from "./template-form";

export default async function SmsTemplatesPage() {
  const t = await getTranslations("smsTemplates");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-3xl" />}>
        <Templates />
      </Suspense>
    </div>
  );
}

async function Templates() {
  await requirePermission("sms.send");
  const { sdb } = await getSchoolDb();
  const [rows, setting] = await Promise.all([smsTemplates(sdb), sdb.schoolSetting.findFirst({ select: { defaultLocale: true } })]);
  return (
    <div className="max-w-3xl space-y-4">
      {rows.map((r) => <TemplateForm key={r.key} template={r} goesIn={setting?.defaultLocale === "en" ? "en" : "bn"} />)}
    </div>
  );
}
