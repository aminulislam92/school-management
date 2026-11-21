// /teachers/12 on a school's site — one teacher's (or staff member's) page (T11.6): only someone
// the school shows on its website; their work here, exams passed, trainings, earlier jobs. No
// personal details (src/server/school/site-people.ts siteProfile). Anything else is not found.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, BookOpen, Briefcase, GraduationCap, Phone } from "lucide-react";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { siteProfile } from "@/server/school/site-people";
import { fileUrl } from "@/server/storage";
import { SiteFrame } from "../../_site/site-frame";

export default function PublicTeacherPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Teacher params={params} />
    </Suspense>
  );
}

async function Teacher({ params }: { params: Promise<{ id: string }> }) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sdb = forSchool(school.id);
  const [p, site] = await Promise.all([siteProfile(sdb, id), sdb.schoolWebsite.findFirst({ select: { showTeachers: true } })]);
  if (!p || site?.showTeachers === false) notFound();
  const t = await getTranslations("site.profile");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const n = (x: number) => format.number(x, { useGrouping: false });
  const nm = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn) || x.nameEn;
  const name = nm(p);
  const photo = p.photo ? fileUrl(p.photo) : null;
  const section = (key: string, icon: React.ReactNode, title: string, children: React.ReactNode) => (
    <section aria-labelledby={`${key}-title`} className="mt-10" id={`profile-${key}`}>
      <h2 id={`${key}-title`} className="mb-4 flex items-center gap-2 border-b-2 border-[var(--site-main)] pb-2 text-xl font-semibold">{icon}{title}</h2>
      {children}
    </section>
  );

  return (
    <SiteFrame schoolId={school.id} id="teacher-profile" active="teachers">
      <Link href="/teachers" className="inline-flex items-center gap-1 text-sm text-[#56616D] hover:text-[#17212B]"><ArrowLeft className="size-4" />{t("all")}</Link>
      <div className="mt-6 flex flex-col items-center gap-6 text-center sm:flex-row sm:items-start sm:text-left">
        <div className="grid size-36 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--site-tint)] ring-2 ring-[var(--site-main)] ring-offset-4">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- the school's own small, already-resized photo
            <img src={photo} alt="" className="size-full object-cover" />
          ) : (
            <span className="text-5xl font-semibold text-[var(--site-main)]" aria-hidden>{[...name][0]}</span>
          )}
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl font-bold leading-snug">{name}</h1>
          <p className="text-lg text-[#2E3A46]">{p.designation}</p>
          <dl className="space-y-1 text-[#56616D]">
            {p.mainSubject && <div><dt className="inline">{t("mainSubject")}: </dt><dd className="inline font-medium text-[#17212B]">{nm(p.mainSubject)}</dd></div>}
            {p.since && <div><dt className="inline">{t("since")}: </dt><dd className="inline font-medium text-[#17212B]">{n(p.since)}</dd></div>}
          </dl>
          {p.phone && (
            <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1.5 text-[var(--site-main)] hover:underline"><Phone className="size-4" aria-hidden />{p.phone}</a>
          )}
        </div>
      </div>

      {p.teaching.length > 0 &&
        section("teaching", <BookOpen className="size-5 text-[var(--site-main)]" aria-hidden />, t("teaching"), (
          <ul className="space-y-1.5">
            {p.teaching.map((s) => (
              <li key={s.nameEn}><span className="font-medium">{nm(s)}</span><span className="text-[#56616D]"> — {s.classes.map(nm).join(", ")}</span></li>
            ))}
          </ul>
        ))}

      {p.educations.length > 0 &&
        section("education", <GraduationCap className="size-5 text-[var(--site-main)]" aria-hidden />, t("education"), (
          <ul className="divide-y divide-[#E2E6EA] border-y border-[#E2E6EA]">
            {p.educations.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <span><span className="font-medium">{e.exam}</span>{e.subject && <span> ({e.subject})</span>}<span className="block text-sm text-[#56616D]">{e.institution}</span></span>
                <span className="text-[#56616D]">{n(e.year)}</span>
              </li>
            ))}
          </ul>
        ))}

      {p.trainings.length > 0 &&
        section("training", <BookOpen className="size-5 text-[var(--site-main)]" aria-hidden />, t("training"), (
          <ul className="divide-y divide-[#E2E6EA] border-y border-[#E2E6EA]">
            {p.trainings.map((x) => (
              <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <span><span className="font-medium">{x.title}</span>{x.organizer && <span className="block text-sm text-[#56616D]">{x.organizer}</span>}</span>
                <span className="text-[#56616D]">{[x.year ? n(x.year) : null, x.days ? t("days", { n: x.days }) : null].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        ))}

      {p.experiences.length > 0 &&
        section("experience", <Briefcase className="size-5 text-[var(--site-main)]" aria-hidden />, t("experience"), (
          <ul className="divide-y divide-[#E2E6EA] border-y border-[#E2E6EA]">
            {p.experiences.map((x) => (
              <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <span><span className="font-medium">{x.designation}</span><span className="block text-sm text-[#56616D]">{x.institution}</span></span>
                <span className="text-[#56616D]">{x.from ? `${n(x.from)} – ${x.to ? n(x.to) : t("now")}` : ""}</span>
              </li>
            ))}
          </ul>
        ))}
    </SiteFrame>
  );
}
