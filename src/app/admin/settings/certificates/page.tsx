// /admin/settings/certificates — the school's own certificate wording (T13.7): the letterhead's
// extra line and who signs; per kind the number's first part and the main sentence(s) in Bangla
// and English, each with its default shown and the placeholders it may use. settings.manage and
// the plan's certificates module. The logo and the signature are on the school profile tab.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { CERTIFICATE_KINDS, CERTIFICATE_PREFIX } from "@/server/certificates/certificate-schema";
import { certificateSettings } from "@/server/certificates/certificate-settings";
import { saveCertificateKindAction, saveLetterheadAction } from "@/server/certificates/certificate-settings-actions";
import { TEXT_VARIANTS } from "@/server/certificates/certificate-text";
import { KindForm, LetterheadForm } from "./certificate-settings-forms";

export default async function CertificateSettingsPage() {
  const t = await getTranslations("certificateSettings");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[32rem] w-full max-w-3xl" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  await requirePermission("settings.manage");
  await requireFeature("certificates");
  const { sdb } = await getSchoolDb();
  const { byKind, letterhead } = await certificateSettings(sdb);
  await connection(); // this year, for the example number
  const year = Number(toDhakaYmd(new Date()).slice(0, 4));
  const t = await getTranslations("certificateSettings");
  const tk = await getTranslations("certificates.kinds");
  const bn = await getTranslations({ locale: "bn", namespace: "certificatePdf" });
  const en = await getTranslations({ locale: "en", namespace: "certificatePdf" });
  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-base">{t("letterhead")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {t.rich("letterheadHint", { link: (c) => <Link href="/admin/settings/school" className="underline">{c}</Link> })}
          </p>
          <LetterheadForm
            initial={{ noteBn: letterhead.noteBn ?? "", noteEn: letterhead.noteEn ?? "", signerBn: letterhead.signerBn ?? "", signerEn: letterhead.signerEn ?? "" }}
            action={saveLetterheadAction}
          />
        </CardContent>
      </Card>
      {CERTIFICATE_KINDS.map((kind) => {
        const own = byKind.get(kind);
        const initial: Record<string, string> = { prefix: own?.prefix ?? "" };
        for (const { variant } of TEXT_VARIANTS[kind]) {
          initial[`${variant}.bn`] = own?.texts[variant]?.bn ?? "";
          initial[`${variant}.en`] = own?.texts[variant]?.en ?? "";
        }
        return (
          <Card key={kind} id={`kind-${kind}`}>
            <CardHeader><CardTitle className="text-base">{tk(kind)}</CardTitle></CardHeader>
            <CardContent>
              <KindForm
                kind={kind}
                defaultPrefix={CERTIFICATE_PREFIX[kind]}
                year={year}
                variants={TEXT_VARIANTS[kind].map((v) => ({
                  variant: v.variant, placeholders: [...v.placeholders], label: TEXT_VARIANTS[kind].length > 1 ? t(`variants.${kind}.${v.variant}`) : null,
                  defaults: { bn: bn.raw(v.key) as string, en: en.raw(v.key) as string },
                }))}
                initial={initial}
                action={saveCertificateKindAction.bind(null, kind)}
              />
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
