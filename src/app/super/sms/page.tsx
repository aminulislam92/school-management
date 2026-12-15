// /super/sms — the platform's SMS (SUPER_ADMIN, US-8.3 as decided: all SMS go through the
// platform; schools only buy and use credits). The provider account, routing, a test SMS.
// The gateway service account ("SMS Gateway for Android", T5.6) and the webhook address it
// reports to. Phones and SIMs: /super/sms/devices (T5.7). Money: /super/sms/report (T5.7a).
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { getFormatter, getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { saveGatewayAction, saveProviderAction, saveRoutingAction, sendTestSmsAction } from "@/server/super/sms-actions";
import { zeroAllCreditsAction } from "@/server/super/sms-report-actions";
import { ZERO_WORD, zeroPreview } from "@/server/super/sms-zero";
import { smsSettings } from "@/server/super/sms-settings";
import { DeliveryUrlBox, GatewayForm, ProviderForm, RoutingForm, TestSmsForm } from "./sms-forms";
import { ZeroAllForm } from "./zero-forms";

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
  const tz = await getTranslations("smsZero");
  const format = await getFormatter();
  const [s, zero] = await Promise.all([smsSettings(), zeroPreview()]);
  const p = s.provider;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const webhookUrl = s.gateway.webhookToken && host ? `${proto}://${host}/api/sms/gateway/${s.gateway.webhookToken}` : null;
  const dlrUrl = p?.dlrToken && host ? `${proto}://${host}/api/sms/webhook/${p.providerKey}?token=${p.dlrToken}` : null;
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
          {p && p.providerKey !== "dev-log" && <DeliveryUrlBox url={dlrUrl} />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("gatewayTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("gatewayHint")}</p>
        </CardHeader>
        <CardContent>
          <GatewayForm action={saveGatewayAction} saved={{ url: s.gateway.url, user: s.gateway.user, hasPassword: s.gateway.hasPassword, hasSigningKey: s.gateway.hasSigningKey }} webhookUrl={webhookUrl} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("routingTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t("routingHint", { devices: s.devices, sims: s.sims })}{" "}
            <Link href="/super/sms/devices" className="underline" id="to-devices">{t("toDevices")}</Link>{" · "}
            <Link href="/super/sms/report" className="underline" id="to-report">{t("toReport")}</Link>
          </p>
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

      <Card id="zero-all-card" className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base">{tz("allTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{tz("allHint")}</p>
        </CardHeader>
        <CardContent>
          <ZeroAllForm action={zeroAllCreditsAction} preview={zero} word={ZERO_WORD} />
        </CardContent>
      </Card>
    </div>
  );
}
