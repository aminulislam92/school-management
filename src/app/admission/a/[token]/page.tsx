// /admission/a/<token> — the parent's own copy of an online application (T6.9): the number to
// quote at the school, what was sent, and where it stands. The token in the link is the only
// key (no login), so search engines are told not to keep it. Prints on one page.
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CheckCircle2 } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { applicationByToken } from "@/server/admission/applications";
import { SiteFrame } from "../../../_site/site-frame";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function ApplicationCopyPage(props: Props) {
  return (
    <Suspense fallback={null}>
      <Copy {...props} />
    </Suspense>
  );
}

async function Copy({ params, searchParams }: Props) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const a = await applicationByToken(forSchool(school.id), (await params).token);
  if (!a) notFound();
  const fresh = (await searchParams).new === "1";
  const t = await getTranslations("apply");
  const tf = await getTranslations("admissionForm");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const fee = Number(a.seat.fee);
  const rows: [string, string | null][] = [
    [t("fields.nameBn"), a.nameBn],
    [t("fields.nameEn"), a.nameEn],
    [t("fields.dateOfBirth"), format.dateTime(a.dateOfBirth, { dateStyle: "long", timeZone: "UTC" })],
    [t("fields.birthRegNo"), a.birthRegNo],
    [t("fields.gender"), tf(`genders.${a.gender}`)],
    [t("fields.religion"), tf(`religions.${a.religion}`)],
    [t("fields.prevSchoolRequired"), [a.prevSchool, a.prevClass].filter(Boolean).join(", ") || null],
    ...(a.group ? [[t("fields.groupId"), bn ? a.group.nameBn : a.group.nameEn] as [string, string]] : []),
    ...(a.sscRoll
      ? ([
          [t("sscTitle"), `${t(`boards.${a.sscBoard}`)}, ${a.sscYear}`],
          [t("sscRollReg"), `${a.sscRoll} / ${a.sscRegNo}`],
          [t("fields.sscGpa"), a.sscGpa],
        ] as [string, string | null][])
      : []),
    [t("fields.fatherName"), a.fatherName],
    [t("fields.motherName"), a.motherName],
    [t("fields.guardianRelation"), tf(`relations.${a.guardianRelation}`)],
    [t("fields.phone"), a.phone],
    [t("fields.address"), a.address],
  ];

  return (
    <SiteFrame schoolId={school.id} id="application-copy">
      {fresh && (
        <div role="status" className="mb-6 flex items-start gap-3 border-l-4 border-[var(--site-main)] bg-[var(--site-tint)] p-4 print:hidden" id="apply-done">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[var(--site-main)]" />
          <div>
            <p className="font-semibold">{t("doneTitle")}</p>
            <p className="text-sm text-[#2E3A46]">{t("doneHint")}</p>
          </div>
        </div>
      )}

      <article className="border border-[#AEB7C0] p-5 sm:p-8 print:border-0 print:p-0">
        <header className="border-b-2 border-[var(--site-main)] pb-4 text-center">
          <p className="text-xl font-bold">{bn ? school.nameBn : school.nameEn}</p>
          <p className="text-sm text-[#56616D]">{a.circular.title}</p>
          <p className="mt-2 font-semibold">{t("copyTitle")}</p>
        </header>

        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-[#56616D]">{t("appNo")}</p>
            <p className="font-mono text-3xl font-bold tracking-wide text-[var(--site-main)]" id="copy-appno">{a.appNo}</p>
          </div>
          <dl className="text-right text-sm">
            <div><dt className="inline text-[#56616D]">{t("class")}: </dt><dd className="inline font-semibold">{bn ? a.seat.class.nameBn : a.seat.class.nameEn}</dd></div>
            <div><dt className="inline text-[#56616D]">{t("session")}: </dt><dd className="inline">{a.circular.session.name}</dd></div>
            <div><dt className="inline text-[#56616D]">{t("appliedOn")}: </dt><dd className="inline">{format.dateTime(a.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</dd></div>
          </dl>
        </div>

        <dl className="mt-6 grid border-t border-[#E2E6EA] sm:grid-cols-2 sm:gap-x-8">
          {rows.map(([k, val]) => (
            <div key={k} className="grid grid-cols-[9rem_1fr] gap-2 border-b border-[#E2E6EA] py-2 text-sm">
              <dt className="text-[#56616D]">{k}</dt>
              <dd className="break-words font-medium">{val ?? "—"}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="border border-[#E2E6EA] p-4">
            <p className="text-sm text-[#56616D]">{t("status")}</p>
            <p className="mt-1 text-lg font-bold" id="copy-status" data-status={a.status}>{t(`statuses.${a.status}`)}</p>
            <p className="mt-1 text-sm text-[#2E3A46]">{t(`statusHints.${a.status}`)}</p>
          </div>
          <div className="border border-[#E2E6EA] p-4">
            <p className="text-sm text-[#56616D]">{t("fee")}</p>
            <p className="mt-1 text-lg font-bold">{fee === 0 ? t("free") : format.number(fee, { style: "currency", currency: "BDT", maximumFractionDigits: 2 })}</p>
            <p className="mt-1 text-sm text-[#2E3A46]">{fee === 0 ? t("feeNone") : t("feeLater")}</p>
          </div>
        </div>

        <p className="mt-6 text-xs text-[#56616D]">{t("keepCopy")}</p>
      </article>

      <div className="mt-6 flex flex-wrap items-center gap-3 print:hidden">
        <PrintButton label={t("print")} />
        <Link href="/admission" className="text-sm text-[var(--site-main)] underline underline-offset-4">{t("allCirculars")}</Link>
      </div>
    </SiteFrame>
  );
}
