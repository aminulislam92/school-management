// The main domain's home page (edu.diverceit.com): the product website for schools that may buy.
//   header     logo, menu (on phones a ☰ drop-down at the left of the second line), phone, language, "free demo"
//   hero       what it is, try / WhatsApp, the dashboard and the guardian's phone, playing a school
//              morning once: attendance counts up, the guardian's SMS, a fee paid (hero-live.tsx)
//   at a glance, the old pains and their answers, three big chores gone (big-three.tsx: fees in cash
//   or online, online admission, promotion), admission step by step (admission-path.tsx), a school
//   day (school-day.tsx), paperwork to print (paper-work.tsx), from anywhere (find-anywhere.tsx),
//   the features in six groups, Bangladeshi rules, each role's gains (tabs), the demo school's
//   logins, the school website, the price calculator,
//   four steps, questions, the demo request form, and the footer (with the super admin's login)
// On wide screens, dots at the right show where on the page one is and jump to each part.
// Price and contact come from the super admin's settings (/super/settings), the demo links from
// the demo school (isDemo). Pictures: public/product and the manual's screenshots.
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { toBanglaDigits } from "@/lib/bangla";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { demoSchoolUrl, getProductSite } from "@/server/product/product-site";
import { whatsappNumber } from "@/server/product/product-site-schema";
import { DemoRequestForm } from "./demo-request-form";
import { FindAnywhere } from "./find-anywhere";
import { AdmissionPath } from "./admission-path";
import { BigThree } from "./big-three";
import { AttendanceCount } from "./hero-live";
import { MobileMenu } from "./mobile-menu";
import { PaperWork } from "./paper-work";
import { PriceCalculator } from "./price-calculator";
import { RoleTabs } from "./role-tabs";
import { SchoolDay } from "./school-day";
import { SectionDots } from "./section-dots";

const G = "#0E3B2B";
const H2 = "text-3xl font-bold leading-tight text-[#0E3B2B] sm:text-4xl";
const LEAD = "mt-3 max-w-3xl text-lg leading-relaxed text-[#3D4A44]";

function Logo({ size = 38 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <rect width="40" height="40" rx="10" fill="#D9951A" />
      <path d="M9 14c4-2 8-2 11 1v15c-3-3-7-3-11-1z" fill={G} />
      <path d="M31 14c-4-2-8-2-11 1v15c3-3 7-3 11-1z" fill={G} opacity="0.75" />
      <circle cx="20" cy="9.5" r="2.4" fill={G} />
    </svg>
  );
}

function Tick() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1F7A4D" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

/** The faint lotus alpona behind the hero (our own drawing, as on the school sites). */
function Lotus({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden className={className}>
      <circle cx="100" cy="100" r="30" /><circle cx="100" cy="100" r="58" /><circle cx="100" cy="100" r="92" />
      <path d="M100 42c10 18 10 40 0 58-10-18-10-40 0-58zM100 158c10-18 10-40 0-58-10 18-10 40 0 58zM42 100c18-10 40-10 58 0-18 10-40 10-58 0zM158 100c-18-10-40-10-58 0 18 10 40 10 58 0z" />
      <path d="M59 59c20 5 36 21 41 41-20-5-36-21-41-41zM141 141c-20-5-36-21-41-41 20 5 36 21 41 41zM141 59c-5 20-21 36-41 41 5-20 21-36 41-41zM59 141c5-20 21-36 41-41-5 20-21 36-41 41z" />
    </svg>
  );
}

// the dots at the right (section-dots.tsx): the top bar, six groups of the sections below and the
// footer, each marked with its group's data-dot; a dot takes you to its group's first section
const DOTS = [
  { key: "topbar", href: "#topbar" },
  { key: "start", href: "#top" },
  { key: "features", href: "#why" },
  { key: "demo", href: "#demo" },
  { key: "website", href: "#website" },
  { key: "pricing", href: "#pricing" },
  { key: "contact", href: "#faq" },
  { key: "footer", href: "#footer" },
] as const;

type Pain = { before: string; title: string; text: string };
type Group = { title: string; items: string[] };
type RoleText = { name: string; points: string[] };
type DemoRole = { role: string; name: string; sees: string; login: string };
type Step = { title: string; text: string };
type AdmitProps = Parameters<typeof AdmissionPath>[0];
type PaperItem = Parameters<typeof PaperWork>[0]["items"][number];
type Faq = { q: string; a: string };

// what each role sees (in the order of productSite.roles.items)
const ROLE_PICS = [
  { img: "/product/dashboard.jpg", pos: "left top" },
  { img: "/product/dashboard.jpg", pos: "center" },
  { img: "/manual/shots/attendance.jpg", pos: "left top" },
  { img: "/product/guardian.jpg", pos: "top" },
  { img: "/product/school-website.jpg", pos: "top" },
];

export async function ProductHome() {
  const t = await getTranslations("productSite");
  const format = await getFormatter();
  await connection(); // the price and contact as the super admin set them now
  const [site, demo] = await Promise.all([getProductSite(), demoSchoolUrl()]);
  const price = format.number(site.pricePerStudent);
  const bn = (await getLocale()) === "bn";
  // "01740 855599", in Bangla digits on the Bangla page
  const phoneBn = site.salesPhone ? (bn ? toBanglaDigits : String)(site.salesPhone.replace(/^(\d{5})/, "$1 ")) : null;
  const tel = site.salesPhone ? `tel:${site.salesPhone}` : null;
  const wa = site.salesPhone ? `https://wa.me/${whatsappNumber(site.salesPhone)}` : null;
  const pains = t.raw("pains.items") as Pain[];
  const groups = t.raw("features.groups") as Group[];
  const rules = t.raw("rules.items") as string[];
  const roles = (t.raw("roles.items") as RoleText[]).map((r, i) => ({ ...r, ...ROLE_PICS[i], alt: r.name }));
  const demos = t.raw("demo.items") as DemoRole[];
  const steps = t.raw("steps.items") as Step[];
  const faq = t.raw("faq.items") as Faq[];
  const ticks = t.raw("hero.ticks") as string[];
  const menu = (["features", "demo", "pricing", "website", "faq"] as const).map((k) => ({ href: `#${k}`, text: t(`menu.${k}`) }));
  const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-lg font-semibold";

  return (
    <div className="bg-white text-[#1B2420]">
      <header id="topbar" data-dot="topbar" className="relative z-30 border-b border-[#E3ECE7] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3 sm:gap-x-6 sm:px-6">
          {/* on a phone: the logo on its own line, then ☰ at the left and the buttons at the right */}
          <a href="#top" className="flex basis-full items-center gap-2.5 no-underline sm:basis-auto">
            <Logo />
            <span className="text-2xl font-bold text-[#0E3B2B]">{t("brand")}</span>
          </a>
          <MobileMenu label={t("menu.label")} open={t("menu.open")} links={menu} />
          <nav aria-label={t("menu.label")} className="hidden gap-5 text-base lg:flex">
            {menu.map((l) => (
              <a key={l.href} href={l.href} className="text-[#0E3B2B] hover:underline">{l.text}</a>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <LocaleSwitcher />
            {tel && phoneBn && (
              <a href={tel} className="hidden min-h-11 items-center rounded-full border border-[#CFDDD5] px-4 font-semibold text-[#0E3B2B] sm:inline-flex">{phoneBn}</a>
            )}
            <a href="#request" className="inline-flex min-h-11 items-center rounded-full bg-[#0E3B2B] px-5 font-semibold text-white hover:bg-[#145C42]">{t("menu.freeDemo")}</a>
          </div>
        </div>
      </header>

      <SectionDots label={t("dots.label")} dots={DOTS.map((d) => ({ ...d, text: t(`dots.${d.key}`) }))} />

      <main id="top">
        {/* hero */}
        <section data-dot="start" className="relative overflow-hidden bg-[#EEF5F0]">
          <Lotus className="pointer-events-none absolute -right-44 -top-40 size-[560px] text-[#0E3B2B] opacity-[0.07]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1fr_1.05fr]">
            <div>
              {/* on a phone the price alone in the pill, and who it's for on its own line under it (both in
                  one pill would wrap into an untidy two-line pill) */}
              <p className="inline-flex items-center gap-2 rounded-full border border-[#CFDDD5] bg-white p-1.5 text-[15px] sm:pr-4">
                <span className="rounded-full bg-[#D9951A] px-3 py-0.5 font-semibold text-[#0E3B2B]">{t("hero.badge", { price })}</span>
                <span className="hidden sm:inline">{t("hero.badgeText")}</span>
              </p>
              <p className="mt-3 flex items-center gap-2 text-[15px] font-medium text-[#0E3B2B] sm:hidden">
                <span className="size-2 shrink-0 rounded-full bg-[#1F7A4D]" aria-hidden />
                {t("hero.badgeText")}
              </p>
              <h1 className="mt-6 text-4xl font-bold leading-[1.1] text-[#0E3B2B] sm:text-5xl lg:text-6xl">{t("hero.title")}</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#3D4A44] sm:text-xl">{t("hero.text")}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="#demo" className={`${button} bg-[#0E3B2B] text-white hover:bg-[#145C42]`}>{t("hero.try")}</a>
                {wa && <a href={wa} target="_blank" rel="noopener" className={`${button} border border-[#CFDDD5] bg-white text-[#0E3B2B]`}>{t("hero.whatsapp")}</a>}
              </div>
              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[15px] text-[#3D4A44]">
                {ticks.map((x) => (
                  <li key={x} className="flex items-center gap-1.5"><Tick />{x}</li>
                ))}
              </ul>
            </div>
            {/* a school morning, played once (hero-live.tsx, globals.css .pl-count/.pl-sms/.pl-fee). On a
                phone too, smaller: the SMS above the laptop, the phone at its corner, the fee popping
                out of the phone to the left; only the GPA card waits for a wider screen. */}
            <div className="relative px-1 pb-8 pt-16 sm:px-5 sm:pb-10 sm:pt-4">
              <div className="relative rounded-t-2xl bg-[#1D2A25] px-2.5 pt-2.5 shadow-[0_30px_60px_-20px_rgba(14,59,43,0.45)]">
                {/* eslint-disable-next-line @next/next/no-img-element -- our own screenshot */}
                <img src="/product/dashboard.jpg" alt={t("hero.dashAlt")} className="block aspect-[16/10] w-full rounded-t object-cover object-left-top" />
                <AttendanceCount label={t("hero.attendance")} present={412} total={430} />
              </div>
              <div className="-mx-6 h-3.5 rounded-b-xl bg-[#C7D3CD]" />
              <div className="absolute bottom-0 right-0 aspect-[1/2.05] w-[5.5rem] rounded-[16px] bg-[#121A17] p-1 shadow-2xl sm:-right-1 sm:w-36 sm:rounded-[22px] sm:p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- our own screenshot */}
                <img src="/product/guardian.jpg" alt={t("hero.phoneAlt")} className="size-full rounded-[12px] object-cover object-top sm:rounded-[17px]" />
                <div className="pl-fee absolute -left-16 right-1 -top-3 flex sm:left-2.5 sm:right-2.5 sm:top-7 items-center gap-1.5 rounded-xl bg-white px-2 py-1.5 shadow-[0_8px_20px_rgba(0,0,0,0.3)]">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#1F7A4D] text-white" aria-hidden>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
                  </span>
                  <span className="text-[11px] leading-tight"><b className="text-[#0E3B2B]">{t("hero.feeTitle")}</b><br />{t("hero.feeText")}</span>
                </div>
              </div>
              <div className="pl-sms absolute left-0 top-0 z-10 flex max-w-64 items-center gap-2.5 rounded-2xl bg-white px-3.5 py-2.5 shadow-[0_16px_36px_rgba(14,59,43,0.18)] sm:-left-3 sm:top-10 sm:px-4 sm:py-3">
                <span className="grid size-8 shrink-0 sm:size-9 place-items-center rounded-xl bg-[#FBF1DC] text-[#8A5A00]" aria-hidden>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H8l-4 4z" /></svg>
                </span>
                <span className="text-[13px] leading-snug sm:text-sm"><b className="text-[#0E3B2B]">{t("hero.smsTitle")}</b><br />{t("hero.smsText")}</span>
              </div>
              <div className="absolute -bottom-1.5 left-6 hidden items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_16px_36px_rgba(14,59,43,0.18)] sm:flex">
                <span className="text-3xl font-bold leading-none text-[#0E3B2B]">{format.number(5, { minimumFractionDigits: 2 })}</span>
                <span className="text-sm leading-snug">GPA · A+<br /><span className="text-[#56616D]">{t("hero.gpaText")}</span></span>
              </div>
            </div>
          </div>
        </section>

        {/* at a glance */}
        <section data-dot="start" aria-label={t("stats.label")} className="relative mx-auto -mt-9 max-w-6xl px-4 sm:px-6">
          {/* four boxes of their own on phones and tablets, one strip with dividers from lg up */}
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-0 lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[#E3ECE7] lg:bg-white lg:shadow-[0_16px_40px_-24px_rgba(14,59,43,0.35)]">
            {[
              [format.number(20), t("stats.modules")],
              [`৳${price}`, t("stats.perStudent")],
              ["বাংলা · English", t("stats.languages")],
              [t("stats.free"), t("stats.website")],
            ].map(([v, l]) => (
              <div key={l} className="flex flex-col justify-center rounded-2xl border border-[#E3ECE7] bg-white px-2 py-4 text-center shadow-[0_12px_28px_-20px_rgba(14,59,43,0.4)] sm:p-5 lg:rounded-none lg:border-0 lg:shadow-none lg:[&:not(:last-child)]:border-r">
                <dt className="sr-only">{l}</dt>
                <dd className="whitespace-nowrap text-xl font-bold text-[#0E3B2B] sm:text-3xl">{v}</dd>
                <dd className="mt-0.5 text-[15px] leading-snug text-[#56616D] sm:text-base">{l}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* pains → answers */}
        <section id="why" data-dot="features" className="mx-auto max-w-6xl scroll-mt-4 px-4 pb-6 pt-20 sm:px-6">
          <h2 className={H2}>{t("pains.title")}</h2>
          <p className={LEAD}>{t("pains.text")}</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {pains.map((p) => (
              <li key={p.title} className="rounded-2xl border border-[#E3ECE7] p-5">
                <p className="text-[15px] text-[#8A4B00]"><span className="sr-only">{t("pains.before")}: </span><s>{p.before}</s></p>
                <p className="mt-2 text-xl font-semibold text-[#0E3B2B]">{p.title}</p>
                <p className="mt-1.5 leading-relaxed text-[#3D4A44]">{p.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* fees in cash or online, online admission, year-end promotion */}
        <BigThree />

        {/* online admission step by step: Class 6 by lottery, Class 9 by an admission test */}
        <section id="admission" data-dot="features" className="mx-auto max-w-6xl scroll-mt-4 px-4 pt-20 sm:px-6">
          <h2 className={H2}>{t("admit.title")}</h2>
          <p className={LEAD}>{t("admit.text")}</p>
          <AdmissionPath
            label={t("admit.label")}
            tabs={t.raw("admit.tabs") as AdmitProps["tabs"]}
            steps={t.raw("admit.steps") as AdmitProps["steps"]}
            rules={t.raw("admit.rules") as AdmitProps["rules"]}
            ui={t.raw("admit.ui") as AdmitProps["ui"]}
            digits={[1, 2, 3, 4, 5, 6].map((n) => format.number(n))}
          />
        </section>

        {/* the everyday features as one school day: machine, routine, plans, homework, library, leave, marks */}
        <SchoolDay />

        {/* cards, certificates and reports to print */}
        <section id="paper" data-dot="features" className="mx-auto max-w-6xl scroll-mt-4 px-4 pb-20 pt-4 sm:px-6">
          <h2 className={H2}>{t("paper.title")}</h2>
          <p className={LEAD}>{t("paper.text")}</p>
          <PaperWork items={t.raw("paper.items") as PaperItem[]} label={t("paper.label")} />
        </section>

        {/* from anywhere, day or night: the search */}
        <FindAnywhere />

        {/* features */}
        <section id="features" data-dot="features" className="mx-auto max-w-6xl scroll-mt-4 px-4 py-16 sm:px-6">
          <h2 className={H2}>{t("features.title")}</h2>
          <p className={LEAD}>{t("features.text")}</p>
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {groups.map((g) => (
              <div key={g.title} className="rounded-2xl bg-[#F6FAF8] p-6">
                <h3 className="text-xl font-bold text-[#0E3B2B]">{g.title}</h3>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-[#2C3833]">
                  {g.items.map((x) => <li key={x}>{x}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* made for Bangladesh */}
        <section data-dot="features" className="bg-[#0E3B2B] text-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-3xl font-bold leading-tight sm:text-4xl">{t("rules.title")}</h2>
            <p className="mt-3 max-w-3xl text-lg text-[#CFE3D7]">{t("rules.text")}</p>
            <ul className="mt-7 flex flex-wrap gap-2.5">
              {rules.map((r) => <li key={r} className="rounded-full border border-white/25 px-4 py-2">{r}</li>)}
            </ul>
          </div>
        </section>

        {/* roles */}
        <section data-dot="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className={H2}>{t("roles.title")}</h2>
          <RoleTabs roles={roles} label={t("roles.label")} />
        </section>

        {/* demo school */}
        <section id="demo" data-dot="demo" className="scroll-mt-4 bg-[#EEF5F0]">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className={H2}>{t("demo.title")}</h2>
            <p className={LEAD}>{t("demo.text")}</p>
            {demo ? (
              <>
                <ul className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {demos.map((d) => (
                    <li key={d.role} className="flex flex-col gap-2.5 rounded-2xl border border-[#DDE6E1] bg-white p-5 transition-[transform,box-shadow] duration-200 motion-safe:hover:-translate-y-1 motion-safe:focus-within:-translate-y-1 hover:shadow-[0_18px_36px_-18px_rgba(14,59,43,0.4)] focus-within:shadow-[0_18px_36px_-18px_rgba(14,59,43,0.4)]">
                      <p className="text-xl font-bold text-[#0E3B2B]">{d.name}</p>
                      <p className="leading-relaxed text-[#3D4A44]">{d.sees}</p>
                      <p className="text-sm text-[#56616D]">{t("demo.login")}: <b className="text-[#1B2420]">{d.login}</b> · {t("demo.password")}: <b className="text-[#1B2420]">demo1234</b></p>
                      <a href={`${demo}/login?as=${d.role}`} className="mt-auto inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0E3B2B] font-semibold text-white hover:bg-[#145C42]" id={`demo-${d.role.toLowerCase()}`}>{t("demo.enter")}</a>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-[15px] text-[#3D4A44]">{t("demo.reset")}</p>
              </>
            ) : (
              <p className="mt-6 rounded-2xl bg-white p-5 text-lg">{t("demo.soon")}</p>
            )}
          </div>
        </section>

        {/* the school website */}
        <section id="website" data-dot="website" className="mx-auto grid max-w-6xl scroll-mt-4 items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <h2 className={H2}>{t("website.title")}</h2>
            <p className={LEAD}>{t("website.text")}</p>
            <ul className="mt-4 list-disc space-y-1 pl-5 text-lg">
              {(t.raw("website.items") as string[]).map((x) => <li key={x}>{x}</li>)}
            </ul>
            {demo && <a href={demo} className={`${button} mt-6 border border-[#CFDDD5] text-[#0E3B2B]`}>{t("website.see")}</a>}
          </div>
          <div className="overflow-hidden rounded-2xl border border-[#D5DED9] shadow-[0_24px_50px_-24px_rgba(14,59,43,0.45)]">
            <div className="flex h-8 items-center gap-1.5 bg-[#EEF2F0] px-3" aria-hidden>
              <span className="size-2.5 rounded-full bg-[#C5CEC9]" /><span className="size-2.5 rounded-full bg-[#C5CEC9]" /><span className="size-2.5 rounded-full bg-[#C5CEC9]" />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element -- our own screenshot */}
            <img src="/product/school-website.jpg" alt={t("website.alt")} loading="lazy" className="block aspect-[16/11] w-full object-cover object-top" />
          </div>
        </section>

        {/* price */}
        <section id="pricing" data-dot="pricing" className="scroll-mt-4 bg-[#F6FAF8]">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className={H2}>{t("pricing.title")}</h2>
            <p className={LEAD}>{t("pricing.text", { price })}</p>
            <PriceCalculator pricePerStudent={site.pricePerStudent} yearFreeMonths={site.yearFreeMonths} demo={demo} />
          </div>
        </section>

        {/* four steps (they do happen in this order) */}
        <section data-dot="pricing" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className={H2}>{t("steps.title")}</h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <li key={s.title} className="border-t-[3px] border-[#0E3B2B] pt-4">
                <p className="text-3xl font-bold text-[#8F5D00]" aria-hidden>{format.number(i + 1)}</p>
                <p className="mt-1 text-xl font-bold text-[#0E3B2B]">{s.title}</p>
                <p className="mt-1.5 leading-relaxed text-[#3D4A44]">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* questions */}
        <section id="faq" data-dot="contact" className="mx-auto max-w-3xl scroll-mt-4 px-4 pb-20 sm:px-6">
          <h2 className={H2}>{t("faq.title")}</h2>
          <div className="mt-6 space-y-2.5">
            {faq.map((f) => (
              <details key={f.q} className="pl-faq group rounded-2xl border border-[#DDE6E1] px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0E3B2B" strokeWidth="2.2" strokeLinecap="round" aria-hidden className="pl-chevron shrink-0 group-open:rotate-180">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </summary>
                <p className="mt-2 leading-relaxed text-[#3D4A44]">{f.a.replace("{price}", price)}</p>
              </details>
            ))}
          </div>
        </section>

        {/* demo request */}
        <section id="request" data-dot="contact" className="scroll-mt-4 bg-[#EEF5F0]">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h2 className={H2}>{t("request.title")}</h2>
              <p className={LEAD}>{t("request.text")}</p>
            </div>
            <DemoRequestForm />
          </div>
        </section>
      </main>

      <footer id="footer" data-dot="footer" className="bg-[#0E3B2B] text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-8 px-4 pb-10 pt-14 sm:px-6">
          <div className="max-w-xl">
            <p className="text-3xl font-bold leading-tight">{t("cta.title")}</p>
            <p className="mt-2 text-lg text-[#CFE3D7]">{t("cta.text")}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {tel && phoneBn && <a href={tel} className={`${button} bg-[#D9951A] text-[#0E3B2B]`}>{phoneBn}</a>}
            {wa && <a href={wa} target="_blank" rel="noopener" className={`${button} border border-white/35 text-white`}>WhatsApp</a>}
          </div>
        </div>
        <svg width="100%" height="20" aria-hidden className="block">
          <defs>
            <pattern id="product-alpona" width="44" height="20" patternUnits="userSpaceOnUse">
              <rect width="44" height="20" fill="#D9951A" /><path d="M22 3c4 4 4 10 0 14-4-4-4-10 0-14z" fill={G} /><circle cx="4" cy="10" r="2" fill={G} /><circle cx="40" cy="10" r="2" fill={G} />
            </pattern>
          </defs>
          <rect width="100%" height="20" fill="url(#product-alpona)" />
        </svg>
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-4 py-5 text-sm text-[#CFE3D7] sm:px-6">
          <span>© {t("brand")} · {[site.salesEmail, t("footer.place")].filter(Boolean).join(" · ")}</span>
          <a href="/login" className="text-[#CFE3D7] underline-offset-4 hover:underline">{t("footer.superLogin")}</a>
        </div>
      </footer>
    </div>
  );
}
