// People on a school's public pages (teachers, staff, the committee): one person's card (round
// photo when there is a public one, else the first letter; name, designation or post, the phone
// number only when ticked), a sliding row of them for the home page (moving by itself, a card every
// 4 seconds, round and round — scroll-row.tsx), and a grid for the full pages.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Phone } from "lucide-react";
import type { SitePerson } from "@/server/school/site-people";
import type { PublicCommittee } from "@/server/school/committee";
import { fileUrl } from "@/server/storage";
import { MemberWindow, type MemberWindowData } from "./member-window";
import { ScrollRow } from "./scroll-row";

/** What a card shows; `key` is the element id ("person-12", "member-3"); `href`: their own page (T11.6). */
export type CardPerson = {
  key: string; name: string; sub: string; photo: string | null; phone: string | null; href?: string; subject?: string | null; degree?: string | null;
  /** a committee member: the card opens their window (member-window.tsx) */
  details?: Pick<MemberWindowData, "presentAddress" | "permanentAddress" | "qualification" | "occupation">;
};

export function staffCards(people: SitePerson[], bn: boolean): CardPerson[] {
  return people.map((p) => ({
    key: `person-${p.id}`, name: (bn && p.nameBn) || p.nameEn, sub: p.designation, photo: p.photo, phone: p.phone, href: `/teachers/${p.id}`,
    subject: p.subject ? (bn && p.subject.nameBn) || p.subject.nameEn : null, degree: p.degree,
  }));
}
export const memberCards = (members: PublicCommittee["members"]): CardPerson[] =>
  members.map((m) => ({
    key: `member-${m.id}`, name: m.name, sub: m.post, photo: m.photo, phone: m.phone,
    details: { presentAddress: m.presentAddress, permanentAddress: m.permanentAddress, qualification: m.qualification, occupation: m.occupation },
  }));

/** `copy`: the same card once more in the row's endless loop — no id, out of the keyboard's way, still clickable. */
export async function PersonCard({ p, copy }: { p: CardPerson; copy?: boolean }) {
  const t = await getTranslations("site.people");
  const tw = await getTranslations("site.committee.window");
  const name = p.name;
  const photo = p.photo ? fileUrl(p.photo) : null;
  return (
    <div className="relative flex h-full flex-col items-center border border-[#E2E6EA] bg-white px-4 pb-5 pt-6 text-center transition duration-200 hover:border-[var(--site-main)] hover:shadow-[0_12px_28px_-14px_rgba(0,0,0,0.35)] motion-safe:hover:-translate-y-1" id={copy ? undefined : p.key}>
      <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--site-tint)] ring-2 ring-[var(--site-main)] ring-offset-2">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the school's own small, already-resized photo
          <img src={photo} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <span className="text-3xl font-semibold text-[var(--site-main)]" aria-hidden>{[...name][0]}</span>
        )}
      </div>
      {/* a div, not a p: the member's window (a dialog) can't sit inside a paragraph */}
      <div className="mt-4 font-semibold leading-snug">
        {/* the whole card opens the page or the window (the phone stays its own link, above it) */}
        {p.details ? (
          <MemberWindow
            id={copy ? `${p.key}-copy` : p.key} copy={copy}
            m={{ name, post: p.sub, photo, phone: p.phone, ...p.details }}
            labels={{ open: tw("open", { name }), close: tw("close"), phone: tw("phone"), presentAddress: tw("presentAddress"), permanentAddress: tw("permanentAddress"), qualification: tw("qualification"), occupation: tw("occupation") }}
          />
        ) : p.href ? <Link href={p.href} tabIndex={copy ? -1 : undefined} className="after:absolute after:inset-0 hover:underline">{name}</Link> : name}
      </div>
      <p className="mt-1 text-sm text-[#56616D]">{p.sub}</p>
      {/* T11.6: a teacher's subject and qualification */}
      {p.subject && <p className="mt-2 text-sm"><span className="text-[#56616D]">{t("subject")}: </span><span className="font-medium text-[var(--site-main)]">{p.subject}</span></p>}
      {p.degree && <p className="mt-1 line-clamp-2 text-xs text-[#56616D]" title={p.degree}>{p.degree}</p>}
      {p.phone && (
        <a href={`tel:${p.phone}`} tabIndex={copy ? -1 : undefined} className="relative z-10 mt-auto inline-flex items-center gap-1.5 pt-3 text-sm text-[var(--site-main)] hover:underline">
          <Phone className="size-3.5" aria-hidden />{p.phone}
        </a>
      )}
    </div>
  );
}

const ITEM = "w-[44%] shrink-0 snap-start sm:w-[30%] md:w-[23%] lg:w-[18.4%]";

/** A row that slides sideways (‹ ›, a finger, the keyboard) and by itself: about 5 on a computer, 2 on a phone. */
export async function PeopleRow({ people, label }: { people: CardPerson[]; label: string }) {
  const t = await getTranslations("site.people");
  return (
    <ScrollRow label={label} prev={t("prev")} next={t("next")}
      auto={{ seconds: 4, dot: t.raw("dot") as string, dots: t("dots") }} // "dot" kept raw: each dot puts its own number in {n}
      copy={people.map((p) => <li key={`copy-${p.key}`} aria-hidden className={ITEM}><PersonCard p={p} copy /></li>)}>
      {people.map((p) => (
        <li key={p.key} className={ITEM}>
          <PersonCard p={p} />
        </li>
      ))}
    </ScrollRow>
  );
}

export function PeopleGrid({ people }: { people: CardPerson[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {people.map((p) => (
        <li key={p.key}>
          <PersonCard p={p} />
        </li>
      ))}
    </ul>
  );
}
