// /admin/settings/late-fees — a late-fee rule per fee type (US-6.5). The daily job
// (/api/cron/late-fees) adds the late fee to overdue invoices by these rules.
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveLateFeeRuleAction } from "@/server/fees/fee-setup-actions";
import { listLateFeeRules } from "@/server/fees/late-fee-rules";
import { LateFeeRuleForm } from "./rule-form";

export default async function LateFeesPage() {
  const t = await getTranslations("lateFees");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
        <Rules />
      </Suspense>
    </div>
  );
}

async function Rules() {
  await requirePermission("fee.setup");
  const t = await getTranslations("lateFees");
  const tt = await getTranslations("feeTypes");
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const rows = await listLateFeeRules(sdb);
  const short = (m: string | null) => (m ? m.replace(/\.00$/, "") : "");

  return (
    <div className="max-w-3xl space-y-4">
      {rows.map((r) => (
        <Card key={r.id} data-fee-type={r.nameEn}>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              {bn ? r.nameBn : r.nameEn}
              <Badge variant="secondary">{tt(`frequencies.${r.frequency}`)}</Badge>
              {r.rule?.isActive ? <Badge variant="outline" className="border-emerald-600 text-emerald-700">{t("onBadge")}</Badge> : <Badge variant="outline">{t("offBadge")}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <LateFeeRuleForm
              id={r.id}
              action={saveLateFeeRuleAction.bind(null, r.id)}
              initial={{
                isActive: r.rule?.isActive ? "on" : "",
                dueDay: String(r.rule?.dueDay ?? 10),
                type: r.rule?.type ?? "FIXED_ONCE",
                amount: short(r.rule?.amount ?? null),
                maxAmount: short(r.rule?.maxAmount ?? null),
              }}
            />
          </CardContent>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">{t("notes")}</p>
    </div>
  );
}
