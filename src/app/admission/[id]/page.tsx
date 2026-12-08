// /admission/3 on a school's site (T6.9): one admission circular — dates, the seats per class
// with fee and how children are chosen, the school's notes — and, while it is open, the
// application form. A draft, another school's or an unknown one is simply not found.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { toDhakaYmd } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { electiveOffer } from "@/server/academic/elective-offer";
import { forSchool } from "@/server/db/school-db";
import { formNeeds, overallPhase, seatPhase } from "@/server/admission/admission-schema";
import { applyAction } from "@/server/admission/apply-actions";
import { admissionOnline } from "@/server/admission/applications";
import { publicCircular } from "@/server/admission/circulars";
import { SiteFrame } from "../../_site/site-frame";
import { ApplyForm } from "../_components/apply-form";
import { PhaseTag } from "../_components/phase-tag";
import { askedKinds, readSeatDocs } from "@/server/admission/admission-docs-schema";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

/** A circular: its own title and notes (T19.1). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const school = await getCurrentSchool();
  const id = Number((await params).id);
  if (!school || !Number.isInteger(id)) return {};
  await connection(); // published by now
  const c = await publicCircular(forSchool(school.id), id, new Date());
  return c ? siteMetadata({ title: c.title, description: c.notes, about: "admission", path: `/admission/${id}` }) : {};
}

export default function CircularPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Circular params={params} />
    </Suspense>
  );
}

async function Circular({ params }: { params: Promise<{ id: string }> }) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  await connection();
  const now = new Date();
  const sdb = forSchool(school.id);
  const [online, c, groups] = await Promise.all([admissionOnline(school.id, now), publicCircular(sdb, id, now), sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } })]);
  if (!online || !c) notFound();
  const subjects = await electiveOffer(sdb, c.seats.map((s) => s.classId)); // T10.9: the subjects to choose (class 9 / 11)
  const t = await getTranslations("apply");
  const td = await getTranslations("apply.docs");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const phase = overallPhase(c, c.seats, now);
  const short = (d: Date) => format.dateTime(d, { day: "numeric", month: "long", timeZone: "Asia/Dhaka" });
  const day = (d: Date) => format.dateTime(d, { dateStyle: "long", timeZone: "Asia/Dhaka" });
  const taka = (s: string) => (Number(s) === 0 ? t("free") : format.number(Number(s), { style: "currency", currency: "BDT", maximumFractionDigits: 2 }));
  const className = (s: (typeof c.seats)[number]) => (bn ? s.class.nameBn : s.class.nameEn);
  // "1 January 2027: 6 to 7 years" — counted on the circular's day (else its last day)
  const ageDay = format.dateTime(c.ageOn ?? c.applyTo, { dateStyle: "long", timeZone: c.ageOn ? "UTC" : "Asia/Dhaka" });
  const ageHint = (s: (typeof c.seats)[number]) =>
    s.minAge === null && s.maxAge === null ? null
      : t(s.minAge !== null && s.maxAge !== null ? "ageRange" : s.minAge !== null ? "ageFrom" : "ageUpTo", { day: ageDay, min: s.minAge ?? 0, max: s.maxAge ?? 0 });

  return (
    <SiteFrame schoolId={school.id} active="admission" id="admission-circular">
      <Link href="/admission" className="inline-flex items-center gap-1 text-sm text-[#56616D] hover:text-[#17212B]"><ArrowLeft className="size-4" />{t("allCirculars")}</Link>
      <div className="mt-6 flex flex-wrap items-center gap-2"><PhaseTag phase={phase} /><span className="text-sm text-[#56616D]">{t("sessionN", { name: c.session.name })}</span></div>
      <h1 className="mt-2 text-3xl font-bold leading-snug">{c.title}</h1>
      <p className="mt-2 text-[#2E3A46]">{t("window", { from: day(c.applyFrom), to: day(c.applyTo) })}</p>

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse text-left" id="public-seats">
          <thead>
            <tr className="border-b-2 border-[var(--site-main)] text-sm text-[#56616D]">
              <th className="py-2 pr-4 font-medium">{t("class")}</th>
              <th className="py-2 pr-4 text-right font-medium">{t("seats")}</th>
              <th className="py-2 pr-4 text-right font-medium">{t("fee")}</th>
              <th className="py-2 pr-4 font-medium">{t("selection")}</th>
              <th className="py-2 font-medium">{t("classStatus")}</th>
            </tr>
          </thead>
          <tbody>
            {c.seats.map((s) => (
              <tr key={s.id} className="border-b border-[#E2E6EA]">
                <td className="py-2.5 pr-4">
                  <span className="font-semibold">{className(s)}</span>
                  {ageHint(s) && <span className="block text-xs text-[#56616D]">{ageHint(s)}</span>}
                  {askedKinds(readSeatDocs(s.docs)).length > 0 && (
                    <span className="block text-xs text-[#56616D]" data-seat-docs={s.id}>
                      {td("listLabel")}: {askedKinds(readSeatDocs(s.docs)).map((k) => `${td(`kinds.${k}`)}${readSeatDocs(s.docs)[k] === "REQUIRED" ? "*" : ""}`).join(", ")}
                    </span>
                  )}
                </td>
                <td className="py-2.5 pr-4 text-right tabular-nums">{format.number(s.seats)}</td>
                <td className="py-2.5 pr-4 text-right tabular-nums">{taka(s.fee)}</td>
                <td className="py-2.5 pr-4">{t(`selections.${s.selection}`)}</td>
                <td className="py-2.5">
                  <PhaseTag phase={seatPhase(c, s, now)} />
                  {(s.applyFrom || s.applyTo) && <span className="mt-0.5 block text-xs text-[#56616D]">{t("ownWindow", { from: short(s.applyFrom ?? c.applyFrom), to: short(s.applyTo ?? c.applyTo) })}</span>}
                  {s.resultAt && <Link href={`/admission/${c.id}/result/${s.id}`} className="mt-1 block text-sm font-semibold text-[var(--site-main)] underline underline-offset-4" data-result={s.id}>{t("seeResult")}</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {c.notes && (
        <section aria-labelledby="notes-title" className="mt-8">
          <h2 id="notes-title" className="text-xl font-bold">{t("notesTitle")}</h2>
          <div className="mt-3 max-w-[68ch] whitespace-pre-line leading-8 text-[#2E3A46]">{c.notes}</div>
        </section>
      )}

      <section aria-labelledby="apply-title" className="mt-10 border-t-4 border-[var(--site-main)] pt-6">
        <h2 id="apply-title" className="text-2xl font-bold">{t("formTitle")}</h2>
        {phase === "open" ? (
          <div className="mt-6">
            <ApplyForm circularId={c.id} action={applyAction.bind(null, c.id)} seats={c.seats.map((s) => ({ id: s.id, classId: s.classId, className: className(s), seats: s.seats, fee: taka(s.fee), selection: s.selection, phase: seatPhase(c, s, now), needs: formNeeds(s.class), ageHint: ageHint(s), minAge: s.minAge, maxAge: s.maxAge, ageDay: c.ageOn ? c.ageOn.toISOString().slice(0, 10) : toDhakaYmd(s.applyTo ?? c.applyTo) }))}
              groups={groups.map((g) => ({ id: g.id, name: bn ? g.nameBn : g.nameEn }))} subjects={subjects} />
          </div>
        ) : (
          <p className="mt-4 bg-[var(--site-tint)] p-4" id="apply-closed">{phase === "upcoming" ? t("opensOn", { day: day(c.applyFrom) }) : t("closedOn", { day: day(c.applyTo) })}</p>
        )}
        <p className="mt-6 text-sm text-[#56616D]">
          {t("alreadyApplied")} <Link href="/admission#find-title" className="font-medium text-[var(--site-main)] underline underline-offset-4">{t("findTitle")}</Link>
        </p>
      </section>
    </SiteFrame>
  );
}
