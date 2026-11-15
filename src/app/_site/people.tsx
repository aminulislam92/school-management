// Teachers and staff on a school's public pages: one person's card (round photo when the school
// ticked it, else the first letter; name, designation, the phone number only when ticked), a
// sliding row of them for the home page, and a grid for /teachers.
import { getLocale, getTranslations } from "next-intl/server";
import { Phone } from "lucide-react";
import type { SitePerson } from "@/server/school/site-people";
import { fileUrl } from "@/server/storage";
import { ScrollRow } from "./scroll-row";

export async function PersonCard({ p }: { p: SitePerson }) {
  const bn = (await getLocale()) === "bn";
  const name = (bn && p.nameBn) || p.nameEn;
  const photo = p.photo ? fileUrl(p.photo) : null;
  return (
    <div className="flex h-full flex-col items-center border border-[#E2E6EA] bg-white px-4 pb-5 pt-6 text-center" id={`person-${p.id}`}>
      <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--site-tint)] ring-2 ring-[var(--site-main)] ring-offset-2">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the school's own small, already-resized photo
          <img src={photo} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <span className="text-3xl font-semibold text-[var(--site-main)]" aria-hidden>{[...name][0]}</span>
        )}
      </div>
      <p className="mt-4 font-semibold leading-snug">{name}</p>
      <p className="mt-1 text-sm text-[#56616D]">{p.designation}</p>
      {p.phone && (
        <a href={`tel:${p.phone}`} className="mt-auto inline-flex items-center gap-1.5 pt-3 text-sm text-[var(--site-main)] hover:underline">
          <Phone className="size-3.5" aria-hidden />{p.phone}
        </a>
      )}
    </div>
  );
}

/** A row that slides sideways (‹ ›, a finger, the keyboard): about 5 on a computer, 2 on a phone. */
export async function PeopleRow({ people, label }: { people: SitePerson[]; label: string }) {
  const t = await getTranslations("site.people");
  return (
    <ScrollRow label={label} prev={t("prev")} next={t("next")}>
      {people.map((p) => (
        <li key={p.id} className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-[23%] lg:w-[18.4%]">
          <PersonCard p={p} />
        </li>
      ))}
    </ScrollRow>
  );
}

export async function PeopleGrid({ people }: { people: SitePerson[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {people.map((p) => (
        <li key={p.id}>
          <PersonCard p={p} />
        </li>
      ))}
    </ul>
  );
}
