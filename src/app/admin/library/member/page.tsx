// /admin/library/member?student=ID | ?staff=ID — one member of the library (T16.3): who (only what
// the library may see), their card now and before, and give / renew / lost → a new card, with the
// fee when ticked. A staff member's library dues. library.manage.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { MemberCardForm } from "@/components/library/card-forms";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { memberCardAction } from "@/server/library/card-actions";
import { memberCards } from "@/server/library/cards";
import { getMember } from "@/server/library/people";
import { getLibrarySettings } from "@/server/library/settings";
import { cardState } from "@/server/services/library";
import { signedFileUrl } from "@/server/storage/signed-url";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function MemberPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
      <Member searchParams={searchParams} />
    </Suspense>
  );
}

async function Member({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("library.manage");
  const sp = await searchParams;
  const studentId = Number(one(sp.student));
  const staffId = Number(one(sp.staff));
  const h = Number.isInteger(studentId) && studentId > 0 ? { studentId } : Number.isInteger(staffId) && staffId > 0 ? { staffId } : null;
  if (!h) notFound();
  const { sdb } = await getSchoolDb();
  const m = await getMember(sdb, h);
  if (!m) notFound();
  await connection(); // "today", and the photo's signed link
  const today = toDhakaYmd(new Date());
  const [{ cards, dues }, settings] = await Promise.all([memberCards(sdb, h), getLibrarySettings(sdb)]);
  const t = await getTranslations("libraryCards");
  const tl = await getTranslations("library");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const date = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: "UTC" });
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const active = cards.find((c) => c.status === "ACTIVE");
  const photo = m.photoUrl ? signedFileUrl(m.photoUrl) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/library" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <div className="flex items-center gap-4">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- small, private, signed
          <img src={photo} alt="" className="size-16 rounded-full object-cover" />
        ) : (
          <div className="flex size-16 items-center justify-center rounded-full bg-muted text-xl font-semibold">{name(m).slice(0, 1)}</div>
        )}
        <div>
          <h1 className="text-2xl font-semibold">{name(m)}</h1>
          <p className="text-sm text-muted-foreground">
            {m.kind === "student"
              ? [m.code, m.enrollment ? tl("lookup.classLine", { cls: name(m.enrollment.section.class), section: m.enrollment.section.name, roll: m.enrollment.roll }) : tl("lookup.noClass")].join(" · ")
              : m.designation}
          </p>
          {!m.member && <Badge variant="outline" className="mt-1 text-destructive">{m.kind === "student" ? t("left") : t("inactiveStaff")}</Badge>}
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">{t("cardNow")}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {active ? (
            <p className="text-sm" id="member-card">
              <span className="font-mono text-base font-semibold">{active.number}</span>{" "}
              <a href={`/api/pdf/library-cards?card=${active.id}`} target="_blank" rel="noopener" className="ml-2 text-xs underline" id="member-card-print">{t("print")}</a>{" "}
              <Badge variant={cardState({ status: active.status, expiresOn: active.expiresOn.toISOString().slice(0, 10) }, today) === "ACTIVE" ? "secondary" : "outline"}>
                {tl(`card.${cardState({ status: active.status, expiresOn: active.expiresOn.toISOString().slice(0, 10) }, today)}`, { date: date(active.expiresOn) })}
              </Badge>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground" id="member-card">{tl("card.none")}</p>
          )}
          {m.member && (
            <MemberCardForm
              action={memberCardAction}
              holder={h}
              can={{ issue: !active, renew: !!active, lost: !!active }}
              fees={{ card: settings.cardFee, lost: settings.lostCardFee }}
            />
          )}
        </CardContent>
      </Card>

      {cards.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("history")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y text-sm" id="member-card-history">
              {cards.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="font-mono font-medium">{c.number}</span>
                  <Badge variant="outline">{tl(`card.${c.status === "ACTIVE" ? cardState({ status: c.status, expiresOn: c.expiresOn.toISOString().slice(0, 10) }, today) : c.status}`, { date: date(c.expiresOn) })}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {t("issuedOn", { date: date(c.issuedOn) })}
                    {c.renewedOn ? ` · ${t("renewedOn", { date: date(c.renewedOn) })}` : ""}
                    {c.replacedBy ? ` · ${t("replacedBy", { number: c.replacedBy.number })}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {m.kind === "staff" && dues.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("dues")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y text-sm" id="member-dues">
              {dues.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-x-3 py-2">
                  <span className="flex-1">{d.description}</span>
                  <span className="tabular-nums">{taka(d.amount.toFixed(2))}</span>
                  <Badge variant={d.status === "DUE" ? "default" : "outline"}>{t(`dueStatus.${d.status}`)}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
