// /admin/homework/new — give homework (T15.7). `?plan=ID`: from a class plan (its section and
// subject, the topic and its assessment as the start); `?section=&subject=`: that pair chosen first.
// Only pairs this person may plan (a teacher: their own).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { HomeworkForm } from "@/components/homework/homework-forms";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveHomeworkAction } from "@/server/lessons/homework-actions";
import { writableSlots } from "@/server/lessons/lesson-plans";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function NewHomeworkPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-2xl" />}>
      <NewHomework searchParams={searchParams} />
    </Suspense>
  );
}

async function NewHomework({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("lessonPlan.write");
  await connection(); // "today"
  const t = await getTranslations("homework");
  const bn = (await getLocale()) === "bn";
  const sp = await searchParams;
  const { sdb } = await getSchoolDb();
  const slots = await writableSlots(sdb, user);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const label = (s: (typeof slots)[number]) => `${name(s.subject)} — ${name(s.section.class)} ${s.section.name}`;
  const today = toDhakaYmd(new Date());
  const planId = Number(one(sp.plan));
  const plan = Number.isInteger(planId) && planId > 0
    ? await sdb.lessonPlan.findFirst({ where: { id: planId }, select: { id: true, sectionId: true, subjectId: true, topic: true, assessment: true } })
    : null;
  const planSlot = plan ? slots.find((s) => s.sectionId === plan.sectionId && s.subjectId === plan.subjectId) : undefined;
  const asked = `${one(sp.section)}:${one(sp.subject)}`;

  return (
    <div className="max-w-2xl space-y-6">
      <Link href="/admin/homework" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("newTitle")}</h1>
        {planSlot && <p className="text-sm text-muted-foreground" id="homework-from-plan">{t("fromPlan", { pair: label(planSlot) })}</p>}
      </div>
      {slots.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSubjects")}</p>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <HomeworkForm
              action={saveHomeworkAction}
              {...(plan && planSlot
                ? { fixed: { sectionId: plan.sectionId, subjectId: plan.subjectId }, lessonPlanId: plan.id }
                : { pairs: slots.map((s) => ({ value: `${s.sectionId}:${s.subjectId}`, label: label(s) })), pair: slots.some((s) => `${s.sectionId}:${s.subjectId}` === asked) ? asked : undefined })}
              saved={{ title: planSlot ? plan!.topic : "", details: planSlot ? (plan!.assessment ?? "") : "", dueDate: addDays(today, 1) }}
              minDate={today}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
