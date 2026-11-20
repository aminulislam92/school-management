// /portal/exam-routine — the chosen child's coming exams (T9.2): by date, only the subjects
// they sit (group, religion, 4th subject, irregular), with the sitting time.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { childExamRoutines } from "@/server/exams/routine";
import { requirePortal } from "@/server/portal/children";
import { clockLabel } from "@/server/services/exam-routine";
import { NoChild } from "../_components/no-child";

export default function PortalExamRoutinePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ExamRoutines />
    </Suspense>
  );
}

async function ExamRoutines() {
  const p = await requirePortal("exams");
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portal");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  if (!p.child.enrollmentId) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noClass")}</p>;
  await connection();
  const today = toDhakaYmd(new Date());
  const exams = await childExamRoutines(p.sdb, p.child.enrollmentId, today);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const day = (ymd: string) => format.dateTime(dateOnly(ymd), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const clock = (hhmm: string) => clockLabel(hhmm, bn);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("examRoutineTitle")}</h1>
      {exams.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="exam-routine-none">{t("noExamRoutine")}</p>
      ) : (
        exams.map((x) => (
          <Card key={x.id} data-exam={x.id}>
            <CardHeader><CardTitle className="text-base">{x.name}</CardTitle></CardHeader>
            <CardContent>
              <ul className="divide-y text-sm">
                {x.items.map((i, k) => (
                  <li key={k} className={i.date && i.date < today ? "flex gap-3 py-2 opacity-50" : "flex gap-3 py-2"} data-date={i.date ?? ""}>
                    <div className="w-40 shrink-0">
                      <div>{i.date ? day(i.date) : t("examUndated")}</div>
                      {i.start && i.end && <div className="text-xs text-muted-foreground">{clock(i.start)} – {clock(i.end)}</div>}
                      {i.date === today && <span className="text-xs text-primary">{t("todayMark")}</span>}
                    </div>
                    <div className="min-w-0 break-words">{name(i)} <span className="text-xs text-muted-foreground">({i.code})</span></div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
