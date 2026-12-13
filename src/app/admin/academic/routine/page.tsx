// /admin/academic/routine?section=12 — a section's weekly class routine (ADMIN, US-9.2, T5.17):
// pick the section, fill the grid, save; a teacher already teaching elsewhere at that time is refused.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { cn } from "cn";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toEnglishDigits } from "@/lib/bangla";
import { getSchoolDb } from "@/lib/tenant";
import { saveRoutineAction } from "@/server/academic/routine-actions";
import { routineEditor, routineSections } from "@/server/academic/routine";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { RoutineGrid } from "./routine-grid";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function RoutinePage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("routinePage");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Routine searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Routine({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("academic.manage");
  await requireFeature("routine");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("routinePage");
  const td = await getTranslations("generalSettings.days");
  const bn = (await getLocale()) === "bn";
  const raw = (await searchParams).section;
  const sectionId = Number(toEnglishDigits(typeof raw === "string" ? raw : ""));

  if (!sectionId) {
    const classes = await routineSections(sdb);
    if (classes.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSections")}</p>;
    return (
      <>
      <a href="/api/pdf/class-routine?all=1" target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm text-primary hover:underline" id="routine-print-all">{t("printAll")}</a>
      <div className="grid max-w-4xl gap-3 sm:grid-cols-2" id="routine-sections">
        {classes.map((c) => (
          <Card key={c.id}>
            <CardHeader><CardTitle className="text-base">{bn ? c.nameBn : c.nameEn}</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {c.sections.map((s) => (
                <Link key={s.id} href={`/admin/academic/routine?section=${s.id}`} className={cn("rounded-md border px-3 py-1.5 text-sm hover:bg-muted", s.periods > 0 && "border-primary/50")} data-section={s.id}>
                  {s.name} <span className="text-xs text-muted-foreground">{s.periods > 0 ? t("periodsSet", { n: s.periods }) : t("notSet")}</span>
                </Link>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
      </>
    );
  }

  const ed = await routineEditor(sdb, sectionId);
  if (!ed) notFound();
  const initial: Record<string, string> = {};
  for (const r of ed.periods) {
    initial[`t:${r.periodNo}:start`] = r.startTime;
    initial[`t:${r.periodNo}:end`] = r.endTime;
    if (r.subjectId) initial[`c:${r.day}:${r.periodNo}:subject`] = String(r.subjectId);
    if (r.staffId) initial[`c:${r.day}:${r.periodNo}:staff`] = String(r.staffId);
    if (r.room) initial[`c:${r.day}:${r.periodNo}:room`] = r.room;
  }
  const periods = Math.max(6, ...ed.periods.map((r) => r.periodNo));
  return (
    <div className="space-y-4">
      <Link href="/admin/academic/routine" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("allSections")}</Link>
      <a href={`/api/pdf/class-routine?section=${sectionId}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm text-primary hover:underline" id="routine-print">{t("print")}</a>
      <h2 className="text-lg font-semibold" id="routine-of">{t("of", { cls: bn ? ed.section.class.nameBn : ed.section.class.nameEn, section: ed.section.name, session: ed.session.name })}</h2>
      <RoutineGrid
        action={saveRoutineAction.bind(null, ed.section.id)}
        days={ed.days.map((d) => ({ key: d, label: td(d) }))}
        subjects={ed.subjects.map((s) => ({ id: s.id, label: `${bn ? s.nameBn : s.nameEn} (${s.code})` }))}
        staff={ed.staff.map((s) => ({ id: s.id, label: bn && s.nameBn ? s.nameBn : s.nameEn }))}
        teacherOf={ed.teacherOf}
        initial={initial}
        initialPeriods={periods}
      />
    </div>
  );
}
