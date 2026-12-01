// /admin/library/desk — lending and returns (T16.5). One box takes every scan: a library card or a
// Student ID picks the member (?member=), a book's accession number then lends it; a book that is
// out opens its return (?return=copyId). The member's card, the books they have (late ones
// marked) and the limit; after a return, what it cost (?returned=loanId). library.manage.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { X } from "lucide-react";
import { DeskScanForm, ReturnForm } from "@/components/library/desk-forms";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { deskScanAction, returnLoanAction } from "@/server/library/desk-actions";
import { memberDesk, memberParam, parseMember, returnView } from "@/server/library/loans";
import { getMember } from "@/server/library/people";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function DeskPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
      <Desk searchParams={searchParams} />
    </Suspense>
  );
}

async function Desk({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("library.manage");
  await connection(); // "today": due dates and fines
  const today = toDhakaYmd(new Date());
  const sp = await searchParams;
  const holder = parseMember(one(sp.member));
  const returnCopy = Number(one(sp.return));
  const returned = Number(one(sp.returned));
  const scanned = one(sp.scanned);
  const t = await getTranslations("libraryDesk");
  const tl = await getTranslations("library");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const date = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const { sdb } = await getSchoolDb();
  const [m, desk, ret, done] = await Promise.all([
    holder ? getMember(sdb, holder) : null,
    holder ? memberDesk(sdb, holder, today) : null,
    Number.isInteger(returnCopy) && returnCopy > 0 ? returnView(sdb, returnCopy, today) : null,
    Number.isInteger(returned) && returned > 0
      ? sdb.bookLoan.findFirst({ where: { id: returned }, select: { lateDays: true, fineAmount: true, fineWaived: true, fineInvoiceId: true, studentId: true, copy: { select: { accessionNo: true, book: { select: { title: true } } } }, dues: { select: { id: true } } } })
      : null,
  ]);
  const memberValue = holder ? memberParam(holder) : null;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>

      <Card>
        <CardContent className="pt-6"><DeskScanForm action={deskScanAction} member={memberValue} /></CardContent>
      </Card>

      {done && (
        <div role="status" id="desk-returned" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/40">
          <p className="font-medium text-emerald-800 dark:text-emerald-300">{t("returned", { accession: done.copy.accessionNo, title: done.copy.book.title })}</p>
          {(done.lateDays ?? 0) > 0 && (
            <p className="mt-1">
              {t("returnedLate", { days: done.lateDays ?? 0, fine: taka(done.fineAmount?.toFixed(2) ?? "0") })}{" "}
              {done.fineWaived ? t("fineWaived") : done.fineInvoiceId ? t("fineBilled") : done.dues.length ? t("fineDue") : Number(done.fineAmount ?? 0) > 0 ? t("fineNoBill") : ""}
            </p>
          )}
        </div>
      )}

      {ret && (
        <Card className="border-amber-300 dark:border-amber-800">
          <CardHeader>
            <CardTitle className="text-base">{t("returnTitle", { accession: ret.copy.accessionNo, title: ret.copy.book.title })}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {t("withWhom", { name: ret.student ? `${name(ret.student)} (${ret.student.studentCode})` : ret.staff ? `${name(ret.staff)} — ${ret.staff.designation}` : "—", card: ret.card.number })}
              {" · "}{t("since", { from: date(ret.issuedOn), due: date(ret.dueOn) })}
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {ret.late > 0 ? <p className="text-sm font-medium text-destructive" id="desk-fine">{t("lateFine", { days: ret.late, fine: taka(ret.fine) })}</p> : <p className="text-sm text-emerald-700 dark:text-emerald-400">{t("onTime")}</p>}
            <ReturnForm action={returnLoanAction.bind(null, ret.id)} member={memberValue} canWaive={can(user.roles, "library.settings")} fine={ret.fine} />
          </CardContent>
        </Card>
      )}

      {m && desk && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                <Link href={`/admin/library/member?${m.kind === "student" ? "student" : "staff"}=${m.id}`} className="hover:underline">{name(m)}</Link>
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {m.kind === "student"
                  ? [m.code, m.enrollment ? tl("lookup.classLine", { cls: name(m.enrollment.section.class), section: m.enrollment.section.name, roll: m.enrollment.roll }) : tl("lookup.noClass")].join(" · ")
                  : m.designation}
              </p>
            </div>
            <Link href="/admin/library/desk" className={buttonVariants({ variant: "ghost", size: "sm" })} aria-label={t("clear")}><X className="size-4" />{t("clear")}</Link>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {scanned && <p className="font-medium text-destructive" id="desk-scanned">{t("scannedDead", { number: scanned })}</p>}
            <p id="desk-card">
              {desk.card ? (
                <Badge variant={desk.card.state === "ACTIVE" ? "secondary" : "outline"} className={desk.card.state === "ACTIVE" ? "" : "text-destructive"}>
                  {desk.card.number} · {tl(`card.${desk.card.state}`, { date: date(desk.card.expiresOn) })}
                </Badge>
              ) : (
                <Badge variant="outline" className="text-destructive">{tl("card.none")}</Badge>
              )}
              {(!desk.card || desk.card.state !== "ACTIVE") && desk.member && (
                <Link href={`/admin/library/member?${m.kind === "student" ? "student" : "staff"}=${m.id}`} className="ml-2 underline">{desk.card ? t("renewHere") : t("giveCardHere")}</Link>
              )}
              {!desk.member && <span className="ml-2 text-destructive">{t("notMember")}</span>}
            </p>
            <p className="text-muted-foreground">{t("outOf", { out: desk.loans.length, limit: desk.limit, days: desk.loanDays })}</p>
            {desk.loans.length > 0 && (
              <ul className="divide-y rounded-md border" id="desk-loans">
                {desk.loans.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <span className="font-mono text-xs">{l.copy.accessionNo}</span>
                    <span className="font-medium">{l.copy.book.title}</span>
                    <span className="ml-auto text-xs">{t("dueOn", { date: date(l.dueOn) })}</span>
                    {l.late > 0 && <Badge variant="destructive">{t("lateDays", { days: l.late })}</Badge>}
                    <Link href={`/admin/library/desk?member=${memberValue}&return=${l.copy.id}`} className="text-xs underline">{t("returnIt")}</Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
