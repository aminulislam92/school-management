// /facilities on a school's site — every facility the school shows (src/server/school/facilities.ts),
// with the whole description. The menu links here while there is one.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { listFacilities } from "@/server/school/facilities";
import { FacilitiesList } from "../_site/facilities";
import { SiteFrame } from "../_site/site-frame";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.nav");
  return siteMetadata({ title: t("facilities"), about: "facilities", path: "/facilities" });
}

export default function PublicFacilitiesPage() {
  return (
    <Suspense fallback={null}>
      <Facilities />
    </Suspense>
  );
}

async function Facilities() {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const rows = await listFacilities(forSchool(school.id));
  if (!rows.length) notFound();
  const t = await getTranslations("site.facilities");
  return (
    <SiteFrame schoolId={school.id} id="facility-list" active="facilities" wide>
      <h1 className="mb-6 text-3xl font-bold">{t("title")}</h1>
      <FacilitiesList rows={rows} />
    </SiteFrame>
  );
}
