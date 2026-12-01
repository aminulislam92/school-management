// /portal/homework — the chosen child's homework (T15.7): their section's, given and not taken
// back, due from two weeks ago on, soonest first; the file through a signed link; whether the
// teacher ticked the child as having handed it in (T15.8).
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { FileText } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { familyHomework } from "@/server/lessons/homework";
import { requirePortal } from "@/server/portal/children";
import { daysLeft } from "@/server/services/homework";
import { signedFileUrl } from "@/server/storage/signed-url";
import { NoChild } from "../_components/no-child";

export default function PortalHomeworkPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Homework />
    </Suspense>
  );
}

async function Homework() {
  const p = await requirePortal("lessonplan");
  if (!p.child) return <NoChild />;
  await connection(); // "today", and the files' signed links
  const t = await getTranslations("portal.homework");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const c = p.child;
  if (!c.sectionId) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noClass")}</p>;
  const today = toDhakaYmd(new Date());
  const rows = await familyHomework(p.sdb, c.sectionId, today, c.enrollmentId);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      {rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="portal-homework-none">{t("none")}</p>
      ) : (
        rows.map((h) => {
          const left = daysLeft(h.dueDate.toISOString().slice(0, 10), today);
          const url = h.fileKey ? signedFileUrl(h.fileKey) : null;
          return (
            <Card key={h.id} data-homework={h.id} className={cn(left < 0 && "opacity-70")}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  <span>{h.title}</span>
                  <Badge variant={left < 0 ? "outline" : left <= 1 ? "default" : "secondary"}>{left < 0 ? t("past") : t("dueIn", { n: left })}</Badge>
                  {h.handedIn !== null && <Badge variant={h.handedIn ? "secondary" : "destructive"} data-handed={h.handedIn ? "yes" : "no"}>{h.handedIn ? t("handedIn") : t("notHandedIn")}</Badge>}
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {bn ? h.subject.nameBn || h.subject.nameEn : h.subject.nameEn} · {t("due", { date: format.dateTime(h.dueDate, { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }) })}
                </p>
              </CardHeader>
              {(h.details || url) && (
                <CardContent className="space-y-2 text-sm">
                  {h.details && <p className="whitespace-pre-line">{h.details}</p>}
                  {url && <a href={url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 underline"><FileText className="size-4" />{t("file")}</a>}
                </CardContent>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
