// /portal/library — the chosen child's library (T16.6): the card (number, valid until, state), the
// books with them now (due date, days late, the fine so far) and the last books returned.
// Only with the library module (requirePortal("library")).
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { BookOpen, IdCard } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { familyLibrary } from "@/server/library/portal";
import { requirePortal } from "@/server/portal/children";
import { lateDaysOn } from "@/server/services/library";
import { NoChild } from "../_components/no-child";

export default function PortalLibraryPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Library />
    </Suspense>
  );
}

async function Library() {
  const p = await requirePortal("library");
  if (!p.child) return <NoChild />;
  await connection(); // "today"
  const t = await getTranslations("portal.library");
  const format = await getFormatter();
  const today = toDhakaYmd(new Date());
  const { card, out, returned } = await familyLibrary(p.sdb, p.child.studentId, today);
  const day = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const cardLeft = card ? lateDaysOn(today, card.expiresOn) : 0; // days until it ends (lateDaysOn counts forward; 0 once past)

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>

      <Card id="portal-library-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><IdCard className="size-4" />{t("cardTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {!card ? (
            <p className="text-muted-foreground">{t("noCard")}</p>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted-foreground">{t("cardNumber")}</dt>
              <dd className="font-mono">{card.number}</dd>
              <dt className="text-muted-foreground">{t("validTill")}</dt>
              <dd className="flex flex-wrap items-center gap-2">
                {day(card.expiresOn)}
                <Badge variant={card.state === "ACTIVE" ? (cardLeft <= 15 ? "default" : "secondary") : "destructive"} data-card-state={card.state}>
                  {card.state === "ACTIVE" ? t("cardLeft", { n: cardLeft }) : t(`cardStates.${card.state}`)}
                </Badge>
              </dd>
            </dl>
          )}
        </CardContent>
      </Card>

      <Card id="portal-library-out">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><BookOpen className="size-4" />{t("outTitle", { n: out.length })}</CardTitle>
        </CardHeader>
        <CardContent>
          {out.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noBooks")}</p>
          ) : (
            <ul className="divide-y text-sm">
              {out.map((l) => {
                const left = lateDaysOn(today, l.dueOn); // days until due
                return (
                  <li key={l.id} className="space-y-1 py-2" data-loan={l.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{l.title}</span>
                      <Badge variant={l.late > 0 ? "destructive" : left <= 2 ? "default" : "secondary"} data-late={l.late}>
                        {l.late > 0 ? t("late", { n: l.late }) : t("dueIn", { n: left })}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">
                      {l.author ? `${l.author} · ` : ""}<span className="font-mono">{l.accessionNo}</span> · {t("taken", { date: day(l.issuedOn) })} · {t("due", { date: day(l.dueOn) })}
                    </p>
                    {l.fine !== "0.00" && <p className="text-destructive">{t("fineSoFar", { amount: taka(l.fine) })}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {returned.length > 0 && (
        <Card id="portal-library-returned">
          <CardHeader>
            <CardTitle className="text-base">{t("returnedTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {returned.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{l.title}</span>
                  <span className="text-muted-foreground">
                    {t("returnedOn", { date: day(l.returnedOn) })}
                    {l.late > 0 && ` · ${t("wasLate", { n: l.late })}`}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
