// /super/sms — the platform's SMS (SUPER_ADMIN, US-8.3 as decided: all SMS go through the
// platform; schools only buy and use credits). The provider account, routing, a test SMS.
// Phones and SIMs come in T5.6–T5.7.
import { Suspense } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { saveProviderAction, saveRoutingAction, sendTestSmsAction } from "@/server/super/sms-actions";
import { smsSettings } from "@/server/super/sms-settings";
import { ProviderForm, RoutingForm, TestSmsForm } from "./sms-forms";

export default async function SuperSmsPage() {
  const t = await getTranslations("superSms");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[36rem] w-full max-w-4xl" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  await requirePermission("super.manage");
  const t = await getTranslations("superSms");
  const format = await getFormatter();
  const s = await smsSettings();
  const p = s.provider;
  return (
    <div className="max-w-4xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("providerTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{p ? t("providerNow", { provider: t(`providers.${p.providerKey}`), when: format.dateTime(p.updatedAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) }) : t("providerNone")}</p>
        </CardHeader>
        <CardContent>
          <ProviderForm
            action={saveProviderAction}
            saved={p && { providerKey: p.providerKey, apiUrl: p.apiUrl, keyLast4: p.apiKeyLast4, senderId: p.senderId, isMasking: p.isMasking, successText: p.successText, cost: (p.costPaisa / 100).toFixed(2) }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("routingTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("routingHint", { devices: s.devices, sims: s.sims })}</p>
        </CardHeader>
        <CardContent>
          <RoutingForm action={saveRoutingAction} routing={s.routing} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("testTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("testHint")}</p>
        </CardHeader>
        <CardContent>
          <TestSmsForm action={sendTestSmsAction} />
        </CardContent>
      </Card>
    </div>
  );
}
