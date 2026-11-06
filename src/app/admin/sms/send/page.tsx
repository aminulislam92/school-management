// /admin/sms/send — one SMS to a group (ADMIN, US-8.2 / 6.8, T5.9): the whole school, a class,
// a section, those who owe fees (with the amount), or the staff. Preview first (people, parts,
// credits, sample texts), then send.
import { Suspense } from "react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { bulkChoices } from "@/server/sms/bulk";
import { BulkSmsForm } from "./bulk-form";

export default async function BulkSmsPage() {
  const t = await getTranslations("bulkSms");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[28rem] w-full max-w-3xl" />}>
        <Form />
      </Suspense>
    </div>
  );
}

async function Form() {
  await requirePermission("sms.send");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("bulkSms");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const c = await bulkChoices(sdb);
  return (
    <div className="max-w-3xl space-y-4">
      <p className="text-sm" id="balance">{t("balance", { n: c.balance })}</p>
      <BulkSmsForm
        classes={c.classes.map((x) => ({ id: x.id, name: bn ? x.nameBn : x.nameEn, sections: x.sections }))}
        dueTemplate={c.templates.find((x) => x.key === "DUE_REMINDER")?.body ?? null}
        balanceText={format.number(c.balance)}
      />
    </div>
  );
}
