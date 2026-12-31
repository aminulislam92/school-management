// /f/<code> on a school's site (T28): the class's entry form, opened from the link or QR code the
// school gave. The code is the only key: no menu links here and search engines keep out.
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { NO_INDEX } from "@/server/school/seo-text";
import { entriesOnline, formByCode } from "@/server/students/entries";
import { checkEntryCodeAction, sendEntryAction, sendEntryCodeAction } from "@/server/students/entry-actions";
import { entryChoices } from "@/server/students/entry-choices";
import { formOpen } from "@/server/students/entry-schema";
import { SiteFrame } from "../../_site/site-frame";
import { EntryForm } from "../_components/entry-form";
import { FindEntry } from "../_components/find-entry";

export const metadata = { ...NO_INDEX, referrer: "same-origin" as const };

export default function EntryPage({ params }: { params: Promise<{ code: string }> }) {
  return <Suspense fallback={null}><Entry params={params} /></Suspense>;
}

async function Entry({ params }: { params: Promise<{ code: string }> }) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const sdb = forSchool(school.id);
  const form = await formByCode(sdb, (await params).code.toLowerCase());
  if (!form) notFound();
  await connection();
  const now = new Date();
  const open = formOpen(form, now) && (await entriesOnline(school.id, now));
  const t = await getTranslations("studentEntry");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const cls = bn ? form.class.nameBn : form.class.nameEn;
  return (
    <SiteFrame schoolId={school.id} id="student-entry">
      <h1 className="text-3xl font-bold leading-snug">{t("title", { class: cls })}</h1>
      <p className="mt-1 text-[#56616D]">{t("sessionN", { name: form.session.name })}</p>
      {open ? (
        <>
          <p className="mt-3 max-w-[68ch] text-[#2E3A46]">{t("intro")}{form.phoneCheck && <> {t("phoneCheck.intro")}</>}{form.closesOn && <> <b>{t("lastDay", { day: format.dateTime(form.closesOn, { dateStyle: "long", timeZone: "UTC" }) })}</b></>}</p>
          <div className="mt-8"><EntryForm action={sendEntryAction.bind(null, form.code)} choices={await entryChoices(sdb, form)} submit={t("submit")} to="copy"
            phoneCheck={form.phoneCheck ? { send: sendEntryCodeAction.bind(null, form.code), check: checkEntryCodeAction.bind(null, form.code) } : undefined} /></div>
        </>
      ) : <p className="mt-6 bg-[var(--site-tint)] p-4 text-lg" id="entry-closed">{t("closed")}</p>}
      <section aria-labelledby="find-title" className="mt-12 border-t-2 border-[#D5DBE0] pt-6">
        <h2 id="find-title" className="text-xl font-bold">{t("find.title")}</h2>
        <p className="mt-1 text-sm text-[#56616D]">{t("find.hint")}</p>
        <FindEntry />
      </section>
    </SiteFrame>
  );
}
