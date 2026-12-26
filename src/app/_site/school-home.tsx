// A school's public home page (T6.8) — what a parent sees at <code>.yourapp.com.
// The idea: the school's own signboard. A solid panel in the school's colour carries its name
// in large Bangla, overlapping the banner photo the way a painted board hangs at the gate;
// the notices sit on a dark board beside the school's introduction. Everything else is quiet.
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, FileText } from "lucide-react";
import { fileUrl } from "@/server/storage";
import type { CircularPhase } from "@/server/admission/admission-schema";
import type { PublicHome } from "@/server/school/website";
import { ReadMore } from "./read-more";
import { address, SiteFooter, SiteHeader, themeStyle } from "./site-chrome";
import { SiteSlider } from "./site-slider";
import { sliderEffectOf, sliderSecondsOf } from "@/server/school/slider-settings";
import { AlponaFlower, AlponaMark, SectionHeading, SideAlpona } from "./alpona";
import { SideLinks } from "./side-links";
import { signboardBorderOf } from "@/server/school/signboard";
import { CountUp } from "./count-up";
import { GallerySections } from "./gallery-sections";
import { HolidayBar } from "./holiday-bar";
import type { HolidayBanner } from "@/server/school/site-holidays-rules";
import { FacilitiesRow } from "./facilities";
import { memberCards, PeopleRow, staffCards } from "./people";

/** A first guess, before the browser measures: longer than this rarely fits the closed box (7 lines). */
const isLong = (text: string) => text.length > 400;

/** An admission circular the home page announces (open or about to open). */
export type HomeAdmission = {
  id: number;
  title: string;
  phase: CircularPhase;
  applyFrom: Date;
  applyTo: Date;
  classes: { name: string; seats: number; open: boolean }[];
};

/** A result just published on the website (the result search is on): a strip that opens /results. */
export type HomeResult = { id: number; title: string; kind: "EXAM" | "FINAL"; session: string; publishedAt: Date };

export async function SchoolHome({
  schoolId,
  home,
  admission = [],
  results = [],
  holiday = null,
}: {
  schoolId: number;
  home: PublicHome;
  admission?: HomeAdmission[];
  results?: HomeResult[];
  /** T27.3: a holiday today or in the next few days */
  holiday?: HolidayBanner | null;
}) {
  const t = await getTranslations("site");
  const tl = await getTranslations("schools.levels");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { site, school, notices, stats, people } = home;
  const slides = home.slides.map((x) => ({ url: fileUrl(x.imageUrl)!, caption: x.caption }));
  const headPhoto = fileUrl(site?.headPhotoUrl);
  const chairPhoto = fileUrl(site?.chairPhotoUrl);
  const year = (y: number) => format.number(y, { useGrouping: false });
  const name = bn ? school.nameBn : school.nameEn;
  const otherName = bn ? school.nameEn : school.nameBn;
  const where = address(school);
  const levels = (school.levels as string[]).map((l) => tl(l)).join(", ");
  const showStats = site?.showStats ?? true;
  const showTeachers = (site?.showTeachers ?? true) && people.counts.teachers + people.counts.staff > 0;

  return (
    <div
      className="isolate flex min-h-screen flex-col bg-white text-[#17212B]"
      style={themeStyle(site?.theme)}
      id="school-home"
    >
      <SideAlpona />
      <SiteHeader school={school} schoolId={schoolId} active="home" />

      {/* The picture slider, and the signboard over its lower left */}
      <section aria-labelledby="school-name" className="relative">
        {/* 5:2 on every screen, so a picture with words on it (a banner) is never cut at the sides */}
        <div className="aspect-[5/2] max-h-[34rem] w-full overflow-hidden bg-[var(--site-tint)]">
          {slides.length > 0 ? (
            <SiteSlider
              slides={slides}
              effect={sliderEffectOf(site?.sliderEffect)}
              seconds={sliderSecondsOf(site?.sliderSeconds)}
              labels={{
                slider: t("slider.label", { school: name }),
                prev: t("slider.prev"),
                next: t("slider.next"),
                show: t("slider.show", { n: "{n}" }),
                picture: t("slider.picture", { n: "{n}", of: "{of}" }),
              }}
            />
          ) : (
            <div
              className="size-full bg-[repeating-linear-gradient(135deg,var(--site-tint)_0_22px,white_22px_44px)]"
              aria-hidden
            />
          )}
        </div>
        <div className="mx-auto site-wide px-4">
          {/* the frame round the board: its border is drawn by globals.css (.site-signboard), as the school picked it */}
          <div className="site-rise site-signboard -mt-6 max-w-2xl shadow-[0_12px_32px_-12px_rgba(0,0,0,0.45)] sm:-mt-14 lg:-mt-20" data-border={signboardBorderOf(site?.signboardBorder)}>
          <div className="relative overflow-hidden bg-[var(--site-main)] p-1.5 text-white">
            <AlponaFlower className="pointer-events-none absolute -right-12 -top-12 size-48 text-white/15 sm:-right-10 sm:-top-10 sm:size-56" />
            <div className="border border-white/40 px-5 py-6 sm:px-8 sm:py-8">
              <h1
                id="school-name"
                className="text-[clamp(1.9rem,5.2vw,3.6rem)] font-bold leading-[1.15] tracking-tight"
              >
                {name}
              </h1>
              <p className="mt-1 text-sm text-white/80 sm:text-base">
                {otherName}
              </p>
              {site?.tagline && (
                <p className="mt-4 text-lg leading-snug sm:text-xl">
                  {site.tagline}
                </p>
              )}
              <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-1 text-sm text-white/85">
                {site?.foundedYear && (
                  <div className="flex gap-1.5">
                    <dt>{t("founded")}</dt>
                    <dd className="font-semibold text-white">
                      {year(site.foundedYear)}
                    </dd>
                  </div>
                )}
                {school.eiin && (
                  <div className="flex gap-1.5">
                    <dt>EIIN</dt>
                    <dd className="font-semibold text-white">{school.eiin}</dd>
                  </div>
                )}
                {where && (
                  <div className="flex gap-1.5">
                    <dt className="sr-only">{t("address")}</dt>
                    <dd>{where}</dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
          </div>
        </div>
      </section>

      {/* from under the slider to the footer: the side link columns (wide screens) run down beside it */}
      <div className="relative flex flex-1 flex-col">
      <SideLinks schoolId={schoolId} />

      {/* T27.3: a holiday today or in the next few days — first under the slider: it changes the visit */}
      {holiday && <HolidayBar banner={holiday} />}

      {/* Admission: a notice nailed under the signboard while a circular is open or coming (T6.9) */}
      {admission.length > 0 && (
        <section
          aria-labelledby="admission-title"
          className="mx-auto mt-8 w-full site-wide px-4"
          id="site-admission"
        >
          <h2 id="admission-title" className="sr-only">
            {t("admissionTitle")}
          </h2>
          <ul className="space-y-3">
            {admission.map((a) => (
              <li
                key={a.id}
                className="flex flex-col gap-3 border-2 border-[var(--site-main)] bg-[var(--site-tint)] p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5"
              >
                <span className="w-fit shrink-0 bg-[var(--site-main)] px-2.5 py-1 text-sm font-bold text-white">
                  {t(`admission.${a.phase === "open" ? "open" : "upcoming"}`)}
                </span>
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/admission/${a.id}`}
                    className="block text-lg font-bold leading-snug hover:underline"
                  >
                    {a.title}
                  </Link>
                  <span className="block text-sm text-[#2E3A46]">
                    {a.phase === "open"
                      ? t("admission.lastDay", {
                          day: format.dateTime(a.applyTo, {
                            dateStyle: "long",
                            timeZone: "Asia/Dhaka",
                          }),
                        })
                      : t("admission.startsOn", {
                          day: format.dateTime(a.applyFrom, {
                            dateStyle: "long",
                            timeZone: "Asia/Dhaka",
                          }),
                        })}
                  </span>
                  {a.classes.length > 0 && (
                    <ul
                      className="mt-2 flex flex-wrap gap-1.5"
                      aria-label={t("admission.classes")}
                    >
                      {a.classes.map((c) => (
                        <li
                          key={c.name}
                          className={`border px-2 py-0.5 text-sm ${c.open ? "border-[var(--site-main)] bg-white font-medium" : "border-[#C3CAD1] text-[#56616D]"}`}
                        >
                          {c.name}
                          {c.open && (
                            <span className="font-normal text-[#56616D]">
                              {" "}
                              · {t("admission.seatsN", { n: c.seats })}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </span>
                <Link
                  href={`/admission/${a.id}`}
                  className="inline-flex h-11 w-fit shrink-0 items-center gap-1.5 bg-[var(--site-main)] px-5 font-semibold text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)]"
                >
                  {a.phase === "open"
                    ? t("admission.apply")
                    : t("admission.details")}
                  <ArrowRight className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Results just published: one strip, each result a line, opening the search with it chosen */}
      {results.length > 0 && (
        <section aria-labelledby="results-title" className="mx-auto mt-8 w-full site-wide px-4" id="site-results">
          <div className="flex flex-col gap-3 border-2 border-[var(--site-main)] bg-white p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
            <span className="w-fit shrink-0 bg-[var(--site-main)] px-2.5 py-1 text-sm font-bold text-white" id="results-title">{t("results.badge")}</span>
            <ul className="min-w-0 flex-1 space-y-1">
              {results.map((r) => (
                <li key={r.id}>
                  <Link href={`/results?r=${r.id}`} className="text-lg font-bold leading-snug hover:underline">
                    {r.title}{r.kind === "FINAL" ? ` · ${t("results.final")}` : ""} · {r.session}
                  </Link>
                  <span className="block text-sm text-[#2E3A46]">
                    {t("results.publishedOn", { day: format.dateTime(r.publishedAt, { dateStyle: "long", timeZone: "Asia/Dhaka" }) })}
                  </span>
                </li>
              ))}
            </ul>
            <Link href="/results" className="inline-flex h-11 w-fit shrink-0 items-center gap-1.5 bg-[var(--site-main)] px-5 font-semibold text-white hover:bg-[var(--site-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-main)]">
              {t("results.see")}
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
      )}

      {/* About + notice board */}
      <div className="mx-auto grid w-full site-wide gap-10 px-4 py-12 lg:grid-cols-[1fr_24rem]">
        <section aria-labelledby="about-title" className="min-w-0">
          <SectionHeading id="about-title">{t("aboutTitle")}</SectionHeading>
          <div className="mt-4 max-w-[68ch] text-[1.05rem] leading-8 text-[#2E3A46]">
            {site?.about ? (
              <ReadMore long={isLong(site.about)} more={t("readMore")} less={t("showLess")}>
                <div className="space-y-4">
                  {site.about.split(/\n{2,}/).map((p, i) => (
                    <p key={i} className="whitespace-pre-line">
                      {p}
                    </p>
                  ))}
                </div>
              </ReadMore>
            ) : (
              <p>{t("aboutFallback", { school: name, levels })}</p>
            )}
          </div>

          {showStats && (
            <dl
              className="mt-10 grid grid-cols-2 gap-px border border-[#E2E6EA] bg-[#E2E6EA] sm:grid-cols-4"
              id="site-stats"
            >
              {[
                { k: "students", v: stats.students },
                { k: "teachers", v: stats.staff },
                { k: "classes", v: stats.classes },
                ...(site?.foundedYear
                  ? [{ k: "years", v: home.thisYear - site.foundedYear }]
                  : []),
              ].map((s) => (
                <div key={s.k} className="bg-white p-5">
                  <dd className="text-3xl font-bold text-[var(--site-main)]">
                    <CountUp value={s.v} locale={bn ? "bn" : "en"} />
                  </dd>
                  <dt className="mt-1 text-sm text-[#56616D]">
                    {t(`stats.${s.k}`)}
                  </dt>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section
          aria-labelledby="notices-title"
          className="self-start bg-[var(--site-deep)] p-1.5 text-white"
          id="site-notices"
        >
          <div className="border border-white/25 p-5">
            <h2 id="notices-title" className="text-xl font-bold">
              {t("noticesTitle")}
            </h2>
            <AlponaMark className="mt-1.5 h-3 w-24 text-white/60" />
            {notices.length === 0 ? (
              <p className="mt-4 text-sm text-white/75">{t("noNotices")}</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {notices.map((x) => (
                  <li key={x.id}>
                    <Link
                      href={`/notices/${x.id}`}
                      className="group flex gap-3 rounded-sm bg-white/[0.06] p-2.5 hover:bg-white/[0.12] focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <span
                        className="flex w-12 shrink-0 flex-col items-center justify-center bg-white py-1 text-[var(--site-deep)]"
                        aria-hidden
                      >
                        <span className="text-xl font-bold leading-none">
                          {format.dateTime(x.publishedAt!, {
                            day: "numeric",
                            timeZone: "Asia/Dhaka",
                          })}
                        </span>
                        <span className="text-[11px] leading-tight">
                          {format.dateTime(x.publishedAt!, {
                            month: "short",
                            timeZone: "Asia/Dhaka",
                          })}
                        </span>
                      </span>
                      <span className="min-w-0">
                        <span className="line-clamp-2 font-medium leading-snug group-hover:underline">
                          {x.title}
                        </span>
                        <span className="sr-only">
                          {format.dateTime(x.publishedAt!, {
                            dateStyle: "long",
                            timeZone: "Asia/Dhaka",
                          })}
                        </span>
                        {x.attachmentUrl && (
                          <span className="mt-1 flex items-center gap-1 text-xs text-white/70">
                            <FileText className="size-3.5" />
                            {t("hasPdf")}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {notices.length > 0 && (
              <Link
                href="/notices"
                className="mt-4 inline-block text-sm font-medium underline underline-offset-4 hover:text-white/80"
                id="site-all-notices"
              >
                {t("allNotices")}
              </Link>
            )}
          </div>
        </section>
      </div>

      {/* The managing committee president's and the head's messages: the president first, side by side when both are there */}
      {(site?.chairMessage || site?.headMessage) && (
        <section
          aria-label={t("messages")}
          className="relative scroll-mt-14 overflow-hidden bg-[var(--site-tint)]"
          id="site-messages"
        >
          <AlponaFlower className="pointer-events-none absolute -left-24 -top-24 size-72 text-[var(--site-main)] opacity-[0.07]" />
          <AlponaFlower className="pointer-events-none absolute -bottom-28 -right-20 size-80 text-[var(--site-main)] opacity-[0.07]" />
          <div
            className={`relative mx-auto grid w-full site-wide items-start gap-12 px-4 py-12 ${site.chairMessage && site.headMessage ? "lg:grid-cols-2 lg:gap-10" : ""}`}
          >
            {site.chairMessage && (
              <Message
                id="site-chair"
                heading={t("chairHeading")}
                message={site.chairMessage}
                photo={chairPhoto}
                person={site.chairName}
                title={site.chairTitle || t("chairDefault")}
                school={name}
                narrow={!!site.headMessage}
                more={t("readMore")}
                less={t("showLess")}
              />
            )}
            {site.headMessage && (
              <Message
                id="site-head"
                heading={t("headTitle", {
                  title: site.headTitle || t("headDefault"),
                })}
                message={site.headMessage}
                photo={headPhoto}
                person={site.headName}
                title={site.headTitle || t("headDefault")}
                school={name}
                narrow={!!site.chairMessage}
                more={t("readMore")}
                less={t("showLess")}
              />
            )}
          </div>
        </section>
      )}

      {/* The managing committee / governing body: a sliding row */}
      {home.committee.members.length > 0 && (
        <section aria-labelledby="committee-title" className="mx-auto w-full site-wide px-4 pt-12" id="site-committee">
          <div className="mb-5 flex items-end justify-between gap-4">
            <SectionHeading id="committee-title">{home.committee.title || t("committee.title")}</SectionHeading>
            {home.committee.members.length > 12 && (
              <Link href="/committee" className="shrink-0 text-sm font-medium text-[var(--site-main)] underline-offset-4 hover:underline">
                {t("people.all", { n: home.committee.members.length })}
              </Link>
            )}
          </div>
          <PeopleRow people={memberCards(home.committee.members.slice(0, 12))} label={home.committee.title || t("committee.title")} />
        </section>
      )}

      {/* Teachers, then other staff: sliding rows (a photo / phone number only where the school ticked it) */}
      {showTeachers && (
        <section aria-label={t("staffTitle")} className="mx-auto w-full site-wide space-y-12 px-4 py-12" id="site-staff">
          {(["teachers", "staff"] as const).map((group) =>
            people[group].length > 0 ? (
              <div key={group} id={`site-${group}`}>
                <div className="mb-5 flex items-end justify-between gap-4">
                  <SectionHeading>{t(`people.${group}`)}</SectionHeading>
                  {people.counts[group] > people[group].length && (
                    <Link href="/teachers" className="shrink-0 text-sm font-medium text-[var(--site-main)] underline-offset-4 hover:underline">
                      {t("people.all", { n: people.counts[group] })}
                    </Link>
                  )}
                </div>
                <PeopleRow people={staffCards(people[group], bn)} label={t(`people.${group}`)} />
              </div>
            ) : null,
          )}
        </section>
      )}

      {/* The facilities: a sliding row of pictures with a few lines */}
      {home.facilities.length > 0 && (
        <section aria-labelledby="facilities-title" className="mx-auto w-full site-wide px-4 pb-12" id="site-facilities">
          <div className="mb-5 flex items-end justify-between gap-4">
            <SectionHeading id="facilities-title">{t("facilities.title")}</SectionHeading>
            <Link href="/facilities" className="shrink-0 text-sm font-medium text-[var(--site-main)] underline-offset-4 hover:underline">{t("facilities.more")}</Link>
          </div>
          <FacilitiesRow rows={home.facilities} auto={site?.facilitiesAuto ?? true} />
        </section>
      )}

      {/* The photo and video galleries: newest first, sliding rows */}
      {(home.gallery.photos.length > 0 || home.gallery.videos.length > 0) && (
        <div className="bg-[var(--site-tint)]" id="site-gallery">
          <div className="mx-auto w-full site-wide px-4 py-12">
            <GallerySections photos={home.gallery.photos} videos={home.gallery.videos} layout="row" counts={home.gallery.counts} />
          </div>
        </div>
      )}

      </div>

      <SiteFooter school={school} schoolId={schoolId} />
    </div>
  );
}

/** One message on the home page: the photo beside it (above it when two messages share the row). */
function Message({
  id,
  heading,
  message,
  photo,
  person,
  title,
  school,
  narrow,
  more,
  less,
}: {
  id: string;
  heading: string;
  message: string;
  photo: string | null;
  person: string | null;
  title: string;
  school: string;
  narrow: boolean;
  more: string;
  less: string;
}) {
  return (
    <div
      className={`grid items-start gap-6 ${photo ? (narrow ? "sm:grid-cols-[9rem_1fr]" : "sm:grid-cols-[11rem_1fr] sm:gap-8") : ""}`}
      id={id}
    >
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt={person ?? ""}
          className={`aspect-[3/4] w-32 border-4 border-white object-cover shadow-sm ${narrow ? "sm:w-36" : "sm:w-44"}`}
        />
      )}
      <figure className="max-w-[68ch]">
        <SectionHeading id={`${id}-title`}>{heading}</SectionHeading>
        <div className="mt-4 text-[1.05rem] leading-8 text-[#2E3A46]">
          <ReadMore long={isLong(message)} more={more} less={less}>
            <blockquote className="border-l-4 border-[var(--site-main)] pl-5">
              {message.split(/\n{2,}/).map((p, i) => (
                <p key={i} className="mb-3 whitespace-pre-line last:mb-0">
                  {p}
                </p>
              ))}
            </blockquote>
          </ReadMore>
        </div>
        {person && (
          <figcaption className="mt-4 pl-6">
            <span className="block font-semibold">{person}</span>
            <span className="text-sm text-[#56616D]">
              {title}, {school}
            </span>
          </figcaption>
        )}
      </figure>
    </div>
  );
}
