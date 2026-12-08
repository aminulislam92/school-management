// /teachers on a school's site — everyone the school shows on its website: teachers, then other
// staff (src/server/school/site-people.ts). The home page's rows link here.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { sitePeople } from "@/server/school/site-people";
import { PeopleGrid, staffCards } from "../_site/people";
import { SiteFrame } from "../_site/site-frame";
import type { Metadata } from "next";
import { siteMetadata } from "@/server/school/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.nav");
  return siteMetadata({ title: t("teachers"), about: "teachers", path: "/teachers" });
}

export default function PublicTeachersPage() {
  return (
    <Suspense fallback={null}>
      <Teachers />
    </Suspense>
  );
}

async function Teachers() {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const sdb = forSchool(school.id);
  const [people, site] = await Promise.all([sitePeople(sdb), sdb.schoolWebsite.findFirst({ select: { showTeachers: true } })]);
  if (site?.showTeachers === false || people.counts.teachers + people.counts.staff === 0) notFound();
  const t = await getTranslations("site.people");
  const bn = (await getLocale()) === "bn";
  return (
    <SiteFrame schoolId={school.id} id="people-list" active="teachers" wide>
      {(["teachers", "staff"] as const).map((group) =>
        people[group].length > 0 ? (
          <section key={group} aria-labelledby={`${group}-title`} className="mb-12 last:mb-0">
            <h1 id={`${group}-title`} className="mb-6 text-3xl font-bold">{t(group)}</h1>
            <PeopleGrid people={staffCards(people[group], bn)} />
          </section>
        ) : null,
      )}
    </SiteFrame>
  );
}
