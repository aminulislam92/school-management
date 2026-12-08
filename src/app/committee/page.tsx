// /committee on a school's site — the whole managing committee / governing body, in the school's
// order (src/server/school/committee.ts). The menu links here while it has members.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { publicCommittee } from "@/server/school/committee";
import { memberCards, PeopleGrid } from "../_site/people";
import { SiteFrame } from "../_site/site-frame";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

export async function generateMetadata(): Promise<Metadata> {
  const school = await getCurrentSchool();
  const t = await getTranslations("site.nav");
  const own = school ? (await forSchool(school.id).schoolWebsite.findFirst({ select: { committeeTitle: true } }))?.committeeTitle : null;
  return siteMetadata({ title: own || t("committee"), about: "committee", path: "/committee" });
}

export default function PublicCommitteePage() {
  return (
    <Suspense fallback={null}>
      <Committee />
    </Suspense>
  );
}

async function Committee() {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const c = await publicCommittee(forSchool(school.id));
  if (!c.members.length) notFound();
  const t = await getTranslations("site.committee");
  return (
    <SiteFrame schoolId={school.id} id="committee-list" active="committee" wide>
      <h1 className="mb-6 text-3xl font-bold">{c.title || t("title")}</h1>
      <PeopleGrid people={memberCards(c.members)} />
    </SiteFrame>
  );
}
