// /f/e/<token> (T28): the family's own copy of what they sent — the entry number, where it stands,
// and the form again while it may still be corrected. The token in the link is the only key.
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PrintButton } from "@/components/print-button";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { NO_INDEX } from "@/server/school/seo-text";
import { fileDataUri } from "@/server/storage/data-uri";
import { canCorrect, entriesOnline, entryByToken } from "@/server/students/entries";
import { checkEntryCodeAction, correctEntryAction, sendEntryCodeAction } from "@/server/students/entry-actions";
import { entryChoices } from "@/server/students/entry-choices";
import { readValues } from "@/server/students/entry-schema";
import { SiteFrame } from "../../../_site/site-frame";
import { EntryForm } from "../../_components/entry-form";

export const metadata = { ...NO_INDEX, referrer: "same-origin" as const };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function EntryCopyPage(props: Props) {
  return <Suspense fallback={null}><Copy {...props} /></Suspense>;
}

async function Copy({ params, searchParams }: Props) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const sdb = forSchool(school.id);
  const e = await entryByToken(sdb, (await params).token);
  if (!e) notFound();
  await connection();
  const now = new Date();
  const editable = canCorrect(e, now) && (await entriesOnline(school.id, now));
  const t = await getTranslations("studentEntry");
  const bn = (await getLocale()) === "bn";
  const photo = await fileDataUri(e.photoKey);
  const tone = e.status === "APPROVED" ? "border-[var(--site-main)] bg-[var(--site-tint)]" : e.status === "PENDING" ? "border-[#AEB7C0] bg-[#F7F8F9]" : "border-[#B42318] bg-[#FEF3F2]";
  return (
    <SiteFrame schoolId={school.id} id="entry-copy">
      {(await searchParams).new === "1" && e.status === "PENDING" && <p role="status" className="mb-6 border-l-4 border-[var(--site-main)] bg-[var(--site-tint)] p-4 text-lg font-semibold print:hidden" id="entry-done">{t("copy.done")}</p>}
      <article className="flex flex-wrap items-start gap-5 border border-[#AEB7C0] p-5">
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element -- the photo itself, inside the page
          <img src={photo} alt="" className="h-32 w-24 border border-[#AEB7C0] object-cover" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm text-[#56616D]">{t("copy.no")}</p>
          <p className="text-4xl font-bold text-[var(--site-main)]" id="entry-no">{e.entryNo}</p>
          <p className="mt-2 text-xl font-semibold">{bn ? e.nameBn : e.nameEn}</p>
          <p>{t("copy.place", { class: bn ? e.form.class.nameBn : e.form.class.nameEn, section: e.section.name, roll: e.roll })}</p>
          <p className="mt-2 text-sm text-[#56616D]">{t("copy.keep")}</p>
        </div>
        <PrintButton label={t("copy.print")} />
      </article>
      <div className={`mt-5 border-l-4 p-4 ${tone}`} id="entry-status" data-status={e.status}>
        <p className="text-lg font-bold">{t(`status.${e.status}`)}</p>
        {e.note && <p className="mt-1">{e.note}</p>}
        <p className="mt-1 text-sm text-[#2E3A46]">{e.student ? t("copy.studentId", { code: e.student.studentCode }) : t(`statusHint.${e.status}`)}</p>
      </div>
      {editable && (
        <details open={e.status === "RETURNED"} className="mt-8 print:hidden" id="entry-edit">
          <summary className="cursor-pointer text-lg font-bold text-[var(--site-main)] underline underline-offset-4">{t("copy.edit")}</summary>
          <div className="mt-6"><EntryForm action={correctEntryAction.bind(null, e.token)} choices={await entryChoices(sdb, e.form)} values={readValues(e.values)} photo={photo ?? undefined} submit={t("copy.save")} to="copy"
            phoneCheck={e.form.phoneCheck ? { send: sendEntryCodeAction.bind(null, e.form.code), check: checkEntryCodeAction.bind(null, e.form.code), savedPhone: e.phone } : undefined} /></div>
        </details>
      )}
    </SiteFrame>
  );
}
