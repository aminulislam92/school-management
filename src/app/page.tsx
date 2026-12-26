import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getCurrentSchool, getTenantHost } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { overallPhase, seatPhase } from "@/server/admission/admission-schema";
import { admissionOnline } from "@/server/admission/applications";
import { publicCirculars } from "@/server/admission/circulars";
import { publicHome } from "@/server/school/website";
import { recentPublicResults } from "@/server/results/public-results";
import { ProductHome } from "./_product/product-home";
import { SchoolJsonLd } from "./_site/json-ld";
import { homeHolidayBanner } from "@/server/school/site-holidays";
import { SchoolHome, type HomeAdmission, type HomeResult } from "./_site/school-home";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";
import { productMetadata } from "@/server/product/product-seo";

// The home page. On a school's site (demo.localhost:3000) it is the school's public home
// page (T6.8, src/app/_site/school-home.tsx). On the main site it is the product website
// (src/app/_product/product-home.tsx): what the software does, the demo, the price, a demo request.
/** The school's home page in search results and shared links (T19.1); the main site has its own. */
export async function generateMetadata(): Promise<Metadata> {
  if ((await getTenantHost()).kind === "root") return productMetadata();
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
  if (tenant.kind === "root") return <ProductHome />;
  const school = await getCurrentSchool();
  if (!school) notFound();
  await connection(); // the notices that are out now, the admission that is open now
  const now = new Date();
  const sdb = forSchool(school.id);
  const bn = (await getLocale()) === "bn";
  const [home, online, recent, holiday] = await Promise.all([publicHome(sdb, school.id, now), admissionOnline(school.id, now), recentPublicResults(sdb, now), homeHolidayBanner(school.id, now)]);
  const results: HomeResult[] = recent.map((r) => ({ id: r.id, title: [bn ? r.class.nameBn : r.class.nameEn, r.exam].filter(Boolean).join(" · "), kind: r.kind, session: r.session, publishedAt: r.publishedAt }));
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
      <SchoolHome schoolId={school.id} home={home} admission={admission} results={results} holiday={holiday} />
    </>
  );
}

