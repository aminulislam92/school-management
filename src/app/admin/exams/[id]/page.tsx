// /admin/exams/12?class=9 — one exam (ADMIN, US-7.1): its details and classes, and for each
// class the subjects with their date and marks split for this exam; the marks entry deadline
// for teachers and the extensions (marks-time-card.tsx).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CalendarDays, IdCard, Lock, PencilLine } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { deleteExamAction, resetExamSubjectsAction, saveExamAction, saveExamSubjectsAction } from "@/server/exams/exam-actions";
import { getExam } from "@/server/exams/exams";
import { setMarksLockedAction } from "@/server/exams/marks-actions";
import { ExamForm } from "../_components/exam-form";
import { examFormOptions } from "../_components/exam-options";
import { DeleteExam } from "./delete-exam";
import { LockButton } from "./marks/lock-button";
import { MarksTimeCard } from "./marks-time-card";
import { ResetButton, SubjectGrid } from "./subject-grid";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ExamPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-6xl" />}>
      <Exam params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Exam({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requirePermission("exam.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const exam = await getExam(sdb, id);
  if (!exam) notFound();
  const t = await getTranslations("exams");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const { sessions, classes } = await examFormOptions(sdb, bn);
  const sp = await searchParams;
  const wanted = Number(Array.isArray(sp.class) ? sp.class[0] : sp.class);
  const cls = exam.classes.find((c) => c.id === wanted) ?? exam.classes[0];
  const lockedClassIds = [...new Set(exam.subjects.filter((s) => s.marks > 0).map((s) => s.classId))];
  const rows = exam.subjects
    .filter((s) => s.classId === cls?.id)
    .map((s) => ({ id: s.id, code: s.subject.code, name: name(s.subject), irregularOnly: s.irregularOnly, compulsory: s.compulsory, marksMode: s.marksMode, counts: s.counts, inRoutine: s.inRoutine, examDate: s.examDate, marks: s.marks, writtenFull: s.writtenFull, writtenPass: s.writtenPass, mcqFull: s.mcqFull, mcqPass: s.mcqPass, practicalFull: s.practicalFull, practicalPass: s.practicalPass }));

  return (
    <div className="max-w-6xl space-y-4">
      <Link href={`/admin/exams?session=${exam.session.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold" id="exam-title">
          {exam.name}
          {exam.marksLocked && (
            <Badge variant="secondary">
              <Lock className="size-3" />
              {t("locked")}
            </Badge>
          )}
        </h1>
        <p className="text-sm text-muted-foreground">
          {exam.session.name} · {t(`types.${exam.type}`)} · {t("subjectCount", { n: exam.subjects.length })}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/admin/exams/${exam.id}/marks`} className={buttonVariants({ size: "sm" })} id="to-marks">
          <PencilLine className="size-3.5" />
          {t("toMarks")}
        </Link>
        <Link href={`/admin/exams/${exam.id}/admit-cards`} className={buttonVariants({ size: "sm", variant: "outline" })} id="to-admit-cards">
          <IdCard className="size-3.5" />
          {t("toAdmitCards")}
        </Link>
        <Link href={`/admin/exams/${exam.id}/routine`} className={buttonVariants({ size: "sm", variant: "outline" })} id="to-routine">
          <CalendarDays className="size-3.5" />
          {t("toRoutine")}
        </Link>
        <LockButton action={setMarksLockedAction.bind(null, exam.id, !exam.marksLocked)} locked={exam.marksLocked} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <Card className="min-w-0">
          <CardHeader className="space-y-3">
            <CardTitle className="text-base">{t("subjectsTitle")}</CardTitle>
            <nav aria-label={t("classes")} className="flex flex-wrap gap-1">
              {exam.classes.map((c) => (
                <Link key={c.id} href={`/admin/exams/${exam.id}?class=${c.id}`} aria-current={c.id === cls?.id ? "page" : undefined} className={cn("rounded-md border px-3 py-1 text-sm", c.id === cls?.id ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {name(c)}
                </Link>
              ))}
            </nav>
          </CardHeader>
          <CardContent className="space-y-3">
            {!cls ? null : rows.length === 0 ? (
              <p id="no-subjects" className="rounded-md border p-4 text-sm text-muted-foreground">
                {t("noSubjects")}{" "}
                <Link href={`/admin/academic/class-subjects?class=${cls.id}`} className="underline">{t("toSetup")}</Link>
              </p>
            ) : (
              <SubjectGrid key={cls.id} action={saveExamSubjectsAction.bind(null, exam.id, cls.id)} rows={rows} />
            )}
            {cls && <ResetButton key={`r${cls.id}`} action={resetExamSubjectsAction.bind(null, exam.id, cls.id)} />}
            <p className="text-xs text-muted-foreground">{t("resetHint")}</p>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">{t("details")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ExamForm
                action={saveExamAction.bind(null, exam.id)}
                sessions={sessions.filter((s) => s.id === exam.sessionId)}
                classes={classes}
                editing
                lockedClassIds={lockedClassIds}
                initial={{ sessionId: String(exam.sessionId), name: exam.name, type: exam.type, startDate: exam.startDate ?? "", endDate: exam.endDate ?? "", classIds: exam.classes.map((c) => String(c.id)) }}
              />
            </CardContent>
          </Card>
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <MarksTimeCard sdb={sdb} examId={exam.id} />
          </Suspense>
          {exam.marks === 0 && exam._count.invoices === 0 && exam._count.resultBatches === 0 && <DeleteExam action={deleteExamAction.bind(null, exam.id)} />}
        </div>
      </div>
    </div>
  );
}
