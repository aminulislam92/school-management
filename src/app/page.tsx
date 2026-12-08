import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentSchool, getTenantHost } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { overallPhase, seatPhase } from "@/server/admission/admission-schema";
import { admissionOnline } from "@/server/admission/applications";
import { publicCirculars } from "@/server/admission/circulars";
import { publicHome } from "@/server/school/website";
import { SchoolJsonLd } from "./_site/json-ld";
import { SchoolHome, type HomeAdmission } from "./_site/school-home";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

// The home page. On a school's site (demo.localhost:3000) it is the school's public home
// page (T6.8, src/app/_site/school-home.tsx). On the main site it is still the temporary card.
/** The school's home page in search results and shared links (T19.1); the main site keeps its own. */
export async function generateMetadata(): Promise<Metadata> {
  return siteMetadata({ path: "/" });
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const tenant = await getTenantHost();
  if (tenant.kind === "root") return <MainSiteCard />;
  const school = await getCurrentSchool();
  if (!school) notFound();
  await connection(); // the notices that are out now, the admission that is open now
  const now = new Date();
  const sdb = forSchool(school.id);
  const bn = (await getLocale()) === "bn";
  const [home, online] = await Promise.all([publicHome(sdb, school.id, now), admissionOnline(school.id, now)]);
  const admission: HomeAdmission[] = online
    ? (await publicCirculars(sdb, now))
        .map((c) => ({
          id: c.id, title: c.title, phase: overallPhase(c, c.seats, now), applyFrom: c.applyFrom, applyTo: c.applyTo,
          // the classes still taking (or about to take) applications; open ones first
          classes: c.seats
            .map((s) => ({ name: bn ? s.class.nameBn : s.class.nameEn, seats: s.seats, phase: seatPhase(c, s, now) }))
            .filter((s) => s.phase === "open" || s.phase === "upcoming")
            .map((s) => ({ name: s.name, seats: s.seats, open: s.phase === "open" })),
        }))
        .filter((c) => c.phase === "open" || c.phase === "upcoming")
    : [];
  return (
    <>
      <SchoolJsonLd />
      <SchoolHome schoolId={school.id} home={home} admission={admission} />
    </>
  );
}

function MainSiteCard() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-md">
        {/* Database and request-time data get their own Suspense boundary. */}
        <Suspense fallback={<CardHeader className="h-24" />}>
          <SiteHeader />
        </Suspense>
        <CardContent className="space-y-4">
          <Suspense fallback={<p className="h-5" />}>
            <Today />
          </Suspense>
          <LocaleSwitcher />
        </CardContent>
      </Card>
    </main>
  );
}

async function SiteHeader() {
  const t = await getTranslations();
  const tenant = await getTenantHost();

  if (tenant.kind === "root") {
    return (
      <CardHeader>
        <CardTitle className="text-2xl">{t("app.name")}</CardTitle>
        <CardDescription>{t("home.mainSite")}</CardDescription>
      </CardHeader>
    );
  }

  const school = await getCurrentSchool();
  if (!school) notFound();
  const locale = await getLocale();

  return (
    <CardHeader>
      <CardTitle className="text-2xl">{locale === "bn" ? school.nameBn : school.nameEn}</CardTitle>
      <CardDescription>
        {t("home.schoolSite")} · {school.code}
      </CardDescription>
    </CardHeader>
  );
}

// Today's date changes on every request, so it is rendered at request time.
async function Today() {
  await connection();
  const t = await getTranslations();
  const format = await getFormatter();

  return (
    <p className="text-sm text-muted-foreground">
      {t("home.today")}: {format.dateTime(new Date(), { dateStyle: "full" })}
    </p>
  );
}
