// /portal/routine — the chosen child's weekly class routine, today first (US-9.2, T5.17).
import { Suspense } from "react";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { cn } from "cn";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { sectionRoutine } from "@/server/academic/routine";
import { requirePortal } from "@/server/portal/children";
import { weekFrom, type Day } from "@/server/services/routine";
import { weekdayOf } from "@/server/services/school-days";
import { NoChild } from "../_components/no-child";

export default function PortalRoutinePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Routine />
    </Suspense>
  );
}

async function Routine() {
  const p = await requirePortal("routine");
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portal");
  const td = await getTranslations("generalSettings.days");
  const bn = (await getLocale()) === "bn";
  await connection();
  const c = p.child;
  if (!c.sectionId || !c.sessionId) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noClass")}</p>;
  const r = await sectionRoutine(p.sdb, c.sectionId, c.sessionId);
  const today = weekdayOf(toDhakaYmd(new Date())) as Day;
  const empty = r.days.every((d) => r.byDay[d].length === 0);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("routineTitle")}</h1>
      {empty ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="routine-none">{t("noRoutine")}</p>
      ) : (
        weekFrom(r.days, today).map((d) => (
          <Card key={d} data-day={d} className={cn(d === today && "border-primary")}>
            <CardHeader><CardTitle className="text-base">{td(d)}{d === today && <span className="ml-2 text-xs font-normal text-primary">{t("todayMark")}</span>}</CardTitle></CardHeader>
            <CardContent>
              {r.byDay[d].length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noClasses")}</p>
              ) : (
                <ul className="divide-y text-sm">
                  {r.byDay[d].map((x) => (
                    <li key={x.periodNo} className="flex gap-3 py-2">
                      <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{x.startTime}–{x.endTime}</span>
                      <span className="min-w-0">
                        <span className="block font-medium">{x.subject ? (bn ? x.subject.nameBn : x.subject.nameEn) : t("free")}</span>
                        <span className="block text-xs text-muted-foreground">
                          {[x.staff ? (bn && x.staff.nameBn ? x.staff.nameBn : x.staff.nameEn) : null, x.room ? t("roomLine", { room: x.room }) : null].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
