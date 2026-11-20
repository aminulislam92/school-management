// /admin/admission/[id]/sms — SMS to the circular's applicants by where they stand (T10.6): fee
// owed, accepted, the admission test, chosen, waiting, not chosen, admitted, or everyone; one
// class or all; own words or the group's template. Preview, send, and the sends so far.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { applicantSmsAction } from "@/server/admission/applicant-sms-actions";
import { applicantGroupCounts, applicantSmsHistory } from "@/server/admission/applicant-sms";
import { getCircular } from "@/server/admission/circulars";
import { ApplicantSmsForm } from "./applicant-sms-form";

type Params = Promise<{ id: string }>;

export default function ApplicantSmsPage({ params }: { params: Params }) {
  return (
    <div className="max-w-3xl space-y-4">
      <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
        <Page params={params} />
      </Suspense>
    </div>
  );
}

async function Page({ params }: { params: Params }) {
  await requirePermission("admission.manage");
  await requirePermission("sms.send");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const c = Number.isInteger(id) && id > 0 ? await getCircular(sdb, id) : null;
  if (!c) notFound();
  const t = await getTranslations("applicantSms");
  const tb = await getTranslations("bulkSms");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const [counts, history, setting] = await Promise.all([applicantGroupCounts(sdb, c.id), applicantSmsHistory(sdb, c.id), sdb.schoolSetting.findFirst({ select: { smsCreditBalance: true } })]);
  const balance = setting?.smsCreditBalance ?? 0;
  const seatName = new Map(c.seats.map((s) => [s.class.nameEn, bn ? s.class.nameBn : s.class.nameEn]));

  return (
    <div className="space-y-4">
      <Link href={`/admin/admission/${c.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{c.title}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <p className="text-sm" id="balance">{tb("balance", { n: balance })}</p>
      <ApplicantSmsForm
        action={applicantSmsAction.bind(null, c.id)}
        seats={c.seats.map((s) => ({ id: s.id, name: bn ? s.class.nameBn : s.class.nameEn }))}
        counts={counts}
        balanceText={format.number(balance)}
      />
      <Card id="sms-history">
        <CardHeader><CardTitle className="text-base">{t("historyTitle")}</CardTitle></CardHeader>
        <CardContent className="text-sm">
          {history.length === 0 ? (
            <p className="text-muted-foreground">{t("noHistory")}</p>
          ) : (
            <ul className="divide-y">
              {history.map((h) => (
                <li key={h.id} className="space-y-1 py-2" data-history={h.group}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">{t.has(`groups.${h.group}`) ? t(`groups.${h.group}`) : h.group} · {h.cls === "all" ? t("allClasses") : (seatName.get(h.cls) ?? h.cls)}</span>
                    <span className="text-muted-foreground">{format.dateTime(h.at, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</span>
                  </div>
                  <p className="text-muted-foreground">{t("historyLine", { n: h.messages, credits: h.credits, who: h.by ? (bn && h.by.nameBn ? h.by.nameBn : h.by.nameEn) : "—" })}</p>
                  <p className="whitespace-pre-wrap rounded-md bg-muted/50 p-2 text-xs">{h.text}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">{t("logsHint")} <Link href="/admin/sms/logs" className="underline underline-offset-4">{t("logsLink")}</Link></p>
        </CardContent>
      </Card>
    </div>
  );
}
