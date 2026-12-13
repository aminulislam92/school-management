// The school's facilities on its public pages: a card each (the 4:3 picture, the name, a few
// lines), a sliding row on the home page (moving by itself unless the school switched it off) and a
// list on /facilities.
import { getTranslations } from "next-intl/server";
import type { FacilityRow } from "@/server/school/facilities";
import { fileUrl } from "@/server/storage";
import { ScrollRow } from "./scroll-row";

function FacilityCard({ f, full, copy }: { f: FacilityRow; full?: boolean; copy?: boolean }) {
  const img = fileUrl(f.imageUrl);
  return (
    <article className="group flex h-full flex-col border border-[#E2E6EA] bg-white transition duration-200 hover:border-[var(--site-main)] hover:shadow-[0_12px_28px_-14px_rgba(0,0,0,0.35)] motion-safe:hover:-translate-y-1" id={copy ? undefined : `facility-${f.id}`}>
      <div className="aspect-[4/3] overflow-hidden bg-[var(--site-tint)]">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element -- the school's own resized picture
          <img src={img} alt="" loading="lazy" className="size-full object-cover transition duration-500 motion-safe:group-hover:scale-105" />
        ) : (
          <div className="size-full bg-[repeating-linear-gradient(135deg,var(--site-tint)_0_18px,white_18px_36px)]" aria-hidden />
        )}
      </div>
      <div className="p-4">
        <h3 className="text-lg font-semibold leading-snug">{f.name}</h3>
        {f.description && <p className={`mt-1.5 whitespace-pre-line text-sm leading-6 text-[#56616D] ${full ? "" : "line-clamp-3"}`}>{f.description}</p>}
      </div>
    </article>
  );
}

const ITEM = "w-[78%] shrink-0 sm:w-[45%] md:w-[31%] lg:w-[23.5%]";

/** The home page's sliding row; `auto`: it also moves by itself, a card every 4 seconds, round and round (the school's choice). */
export async function FacilitiesRow({ rows, auto = true }: { rows: FacilityRow[]; auto?: boolean }) {
  const t = await getTranslations("site.facilities");
  return (
    <ScrollRow
      label={t("title")} prev={t("prev")} next={t("next")}
      auto={auto ? { seconds: 4, dot: t.raw("dot") as string, dots: t("dots") } : undefined} // "dot" kept raw: each dot puts its own number in {n}
      // the same cards once more, for the endless loop: not for screen readers or the keyboard
      copy={auto ? rows.map((f) => <li key={`copy-${f.id}`} aria-hidden inert className={`${ITEM} snap-start`}><FacilityCard f={f} copy /></li>) : undefined}
    >
      {rows.map((f) => (
        <li key={f.id} className={`${ITEM} snap-start`}><FacilityCard f={f} /></li>
      ))}
    </ScrollRow>
  );
}

export function FacilitiesList({ rows }: { rows: FacilityRow[] }) {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((f) => <li key={f.id}><FacilityCard f={f} full /></li>)}
    </ul>
  );
}
