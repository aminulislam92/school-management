// /admin/library — the library (T16.0; books, cards and lending come in T16.1–T16.5). For now the
// narrow lookup of who may borrow: a studying student (Student ID, name, class-section, roll,
// photo) or an active staff member (name, designation, photo), with their library card (T16.2):
// number and state. library.manage (admin, librarian)
// and the plan's library module; no student profile links (the librarian has none).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { type CardView, latestCards } from "@/server/library/cards";
import { findBorrowers, LOOKUP_MIN } from "@/server/library/people";
import { signedFileUrl } from "@/server/storage/signed-url";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function LibraryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
      <Library searchParams={searchParams} />
    </Suspense>
  );
}

function CardBadge({ card, label }: { card: CardView | undefined; label: string }) {
  return (
    <Badge variant={card?.state === "ACTIVE" ? "secondary" : "outline"} className={card && card.state !== "ACTIVE" ? "text-destructive" : ""} data-card={card?.state ?? "none"}>
      {label}
    </Badge>
  );
}

function Photo({ url, name }: { url: string | null; name: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- small, private, signed
    <img src={url} alt="" className="size-12 rounded-full object-cover" />
  ) : (
    <div className="flex size-12 items-center justify-center rounded-full bg-muted font-semibold">{name.slice(0, 1)}</div>
  );
}

async function Library({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("library.manage");
  const t = await getTranslations("library");
  const bn = (await getLocale()) === "bn";
  const raw = one((await searchParams).q).slice(0, 60);
  const { sdb } = await getSchoolDb();
  const r = await findBorrowers(sdb, raw);
  await connection(); // photos' signed links and "today" (a card's end) use the current time
  const cards = await latestCards(sdb, { studentIds: r.students.map((s) => s.id), staffIds: r.staff.map((s) => s.id) }, toDhakaYmd(new Date()));
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const searched = [...r.q].length >= LOOKUP_MIN;
  const format = await getFormatter();
  const cardLabel = (c: CardView | undefined) =>
    c ? `${c.number} · ${t(`card.${c.state}`, { date: format.dateTime(new Date(`${c.expiresOn}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) })}` : t("card.none");

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <form className="flex max-w-xl gap-2" role="search" id="library-lookup">
        <Input name="q" defaultValue={raw} placeholder={t("lookup.placeholder")} aria-label={t("lookup.label")} autoFocus />
        <Button type="submit"><Search className="size-4" />{t("lookup.search")}</Button>
      </form>
      {!searched ? (
        <p className="text-sm text-muted-foreground">{t("lookup.start", { n: LOOKUP_MIN })}</p>
      ) : r.students.length === 0 && r.staff.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="library-none">{t("lookup.none")}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">{t("lookup.students", { n: r.students.length })}</CardTitle></CardHeader>
            <CardContent>
              <ul className="divide-y text-sm" id="library-students">
                {r.students.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2">
                    <Photo url={s.photoUrl ? signedFileUrl(s.photoUrl) : null} name={name(s)} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/admin/library/member?student=${s.id}`} className="font-medium hover:underline">{name(s)}</Link>
                      <div className="text-xs text-muted-foreground">
                        <span className="font-mono">{s.studentCode}</span>
                        {s.enrollment ? ` · ${t("lookup.classLine", { cls: name(s.enrollment.section.class), section: s.enrollment.section.name, roll: s.enrollment.roll })}` : ` · ${t("lookup.noClass")}`}
                      </div>
                    </div>
                    <CardBadge card={cards.student.get(s.id)} label={cardLabel(cards.student.get(s.id))} />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">{t("lookup.staff", { n: r.staff.length })}</CardTitle></CardHeader>
            <CardContent>
              <ul className="divide-y text-sm" id="library-staff">
                {r.staff.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2">
                    <Photo url={s.photoUrl ? signedFileUrl(s.photoUrl) : null} name={name(s)} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/admin/library/member?staff=${s.id}`} className="font-medium hover:underline">{name(s)}</Link>
                      <div className="text-xs text-muted-foreground">{s.designation}</div>
                    </div>
                    <CardBadge card={cards.staff.get(s.id)} label={cardLabel(cards.staff.get(s.id))} />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
