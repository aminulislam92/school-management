// /admin/students/collect?session=3 (T28 "তথ্য সংগ্রহ"): every class with its entry form — off until
// the school needs it. Switching one on gives a link and a QR poster for the families; the paper
// form can be printed at any time. How many have sent, wait and are approved, per class.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FileText, QrCode } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { classForms } from "@/server/students/entries";
import { renewFormCodeAction, setClassFormAction, setDeviceLimitAction, setPhoneCheckAction } from "@/server/students/entry-office-actions";
import { siteAddress } from "@/server/students/school-address";
import { ClassSwitch } from "./_components/class-switch";
import { CopyLink } from "./_components/copy-link";
import { RenewLink } from "./_components/renew-link";
import { DeviceLimitForm } from "./_components/device-limit-form";
import { PhoneCheckSwitch } from "./_components/phone-check-switch";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CollectPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("entryOffice");
  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <Link href="/admin/students" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}><Classes searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Classes({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("student.write");
  await connection();
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("entryOffice");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const sessions = await sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } });
  const wanted = Number((await searchParams).session);
  const session = sessions.find((s) => s.id === wanted) ?? sessions[0];
  if (!session) return <p className="rounded-md border p-6 text-sm text-muted-foreground">{t("noSession")} <Link href="/admin/academic/sessions" className="text-primary underline">{t("toSessions")}</Link></p>;
  const rows = await classForms(sdb, session);
  const today = toDhakaYmd(new Date());
  const site = await siteAddress();
  const credits = (await sdb.schoolSetting.findFirst({ select: { smsCreditBalance: true } }))?.smsCreditBalance ?? 0; // T28.9: what the mobile code would spend from
  return (
    <div className="space-y-4">
      {sessions.length > 1 && (
        <nav aria-label={t("session")} className="flex flex-wrap gap-2">
          {sessions.map((s) => <Link key={s.id} href={`/admin/students/collect?session=${s.id}`} aria-current={s.id === session.id ? "page" : undefined} className={buttonVariants({ variant: s.id === session.id ? "default" : "outline", size: "sm" })}>{s.name}{s.isCurrent && ` · ${t("current")}`}</Link>)}
        </nav>
      )}
      <ul className="divide-y rounded-md border" id="collect-classes">
        {rows.map((c) => {
          const over = !!c.form?.isOpen && !!c.form.closesOn && c.form.closesOn < today;
          const on = !!c.form?.isOpen && !over;
          const sentIn = c.counts.PENDING + c.counts.RETURNED + c.counts.APPROVED;
          return (
            <li key={c.id} className="space-y-3 p-4" data-class={c.id} data-on={on}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">{bn ? c.nameBn : c.nameEn}<Badge variant={on ? "default" : "outline"}>{t(on ? "on" : over ? "over" : "off")}</Badge></p>
                  <p className="text-sm text-muted-foreground">{t("enrolled", { n: c.enrolled })}{c.form?.isOpen && c.form.closesOn && ` · ${t("until", { day: format.dateTime(new Date(c.form.closesOn), { dateStyle: "medium", timeZone: "UTC" }) })}`}</p>
                </div>
                {c.sections === 0
                  ? <p className="text-sm">{t("noSection")} <Link href="/admin/academic/sections" className="text-primary underline">{t("toSections")}</Link></p>
                  : <ClassSwitch key={`${on}:${c.form?.closesOn ?? ""}`} on={on} closesOn={c.form?.closesOn ?? ""} today={today} action={setClassFormAction.bind(null, session.id, c.id)} />}
              </div>
              {c.form && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                  <Link href={`/admin/students/collect/${c.form.id}`} className={buttonVariants({ size: "sm", variant: c.counts.PENDING ? "default" : "outline" })} id={`open-${c.id}`}>{c.counts.PENDING ? t("check", { n: c.counts.PENDING }) : t("openList")}</Link>
                  <span className="text-muted-foreground">{t("counts", { sent: sentIn, approved: c.counts.APPROVED, returned: c.counts.RETURNED })}</span>
                </div>
              )}
              {c.form && (
                <div className="flex flex-wrap items-center gap-2">
                  {on && <CopyLink url={`${site}/f/${c.form.code}`} />}
                  {on && <a href={`/api/pdf/entry-form/${c.form.id}?kind=poster`} target="_blank" className={buttonVariants({ variant: "outline", size: "sm" })}><QrCode className="size-4" />{t("poster")}</a>}
                  <a href={`/api/pdf/entry-form/${c.form.id}`} target="_blank" className={buttonVariants({ variant: "outline", size: "sm" })}><FileText className="size-4" />{t("paper")}</a>
                  {on && <RenewLink action={renewFormCodeAction.bind(null, c.form.id)} />}
                </div>
              )}
              {c.form && <PhoneCheckSwitch on={c.form.phoneCheck} credits={credits} action={setPhoneCheckAction.bind(null, c.form.id)} />}
              {c.form && <DeviceLimitForm formId={c.form.id} value={c.form.perDeviceDay} phoneCheck={c.form.phoneCheck} action={setDeviceLimitAction.bind(null, c.form.id)} />}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground">{t("linkNote")}</p>
    </div>
  );
}
