// /admin/exams/12/marks?section=4&subject=31 — marks entry (TEACHER / CLASS_TEACHER / ADMIN, US-7.2).
// A teacher sees only their assigned section + subject pairs; the admin sees all and can lock.
// `subject` is the exam subject id (one subject of one class in this exam).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Lock } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { previewMarksUploadAction, saveMarksAction, sectionMarksUploadAction, setMarksLockedAction } from "@/server/exams/marks-actions";
import { markSheet, myMarkSheets } from "@/server/exams/marks";
import { ExcelImport } from "./excel-import";
import { LockButton } from "./lock-button";
import { MarkSheetForm } from "./mark-sheet-form";
import { SectionExcel } from "./section-excel";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const num = (v: string | string[] | undefined) => Number(Array.isArray(v) ? v[0] : v);

export default function MarksPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-6xl" />}>
      <Marks params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Marks({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const user = await requirePermission("marks.enter");
  const examId = Number((await params).id);
  if (!Number.isInteger(examId) || examId <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const list = await myMarkSheets(sdb, user, examId);
  if (!list) notFound();
  const t = await getTranslations("marks");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const sp = await searchParams;
  const picked = list.sheets.find((s) => s.sectionId === num(sp.section) && s.examSubjectId === num(sp.subject)) ?? (list.sheets.length === 1 ? list.sheets[0] : undefined);
  const sheet = picked ? await markSheet(sdb, user, examId, picked.sectionId, picked.examSubjectId) : null;
  const isAdmin = can(user.roles, "exam.manage");
  // Sheets grouped by class + section for the side list.
  const groups = new Map<string, typeof list.sheets>();
  for (const s of list.sheets) groups.set(`${name(s.class)} — ${s.section}`, [...(groups.get(`${name(s.class)} — ${s.section}`) ?? []), s]);

  return (
    <div className="max-w-6xl space-y-4">
      <Link href={isAdmin ? `/admin/exams/${examId}` : "/admin/marks"} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {isAdmin ? t("backToExam") : t("back")}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
            {t("title", { exam: list.exam.name })}
            {list.exam.marksLocked && (
              <Badge variant="secondary" id="locked-badge">
                <Lock className="size-3" />
                {t("locked")}
              </Badge>
            )}
          </h1>
          <p className="text-sm text-muted-foreground">{list.exam.session}</p>
        </div>
        {isAdmin && <LockButton action={setMarksLockedAction.bind(null, examId, !list.exam.marksLocked)} locked={list.exam.marksLocked} />}
      </div>

      {list.sheets.length > 0 && !list.exam.marksLocked && (
        <SectionExcel
          examId={examId}
          bn={bn}
          // every section with a sheet of mine, once
          sections={[...new Map(list.sheets.map((x) => [x.sectionId, { id: x.sectionId, label: `${name(x.class)} — ${x.section}` }])).values()]}
          action={sectionMarksUploadAction.bind(null, examId)}
        />
      )}
      {list.sheets.length === 0 ? (
        <p id="no-sheets" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSheets")}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
          <nav aria-label={t("sheets")} className="space-y-3" id="sheet-list">
            {[...groups].map(([label, items]) => (
              <div key={label}>
                <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
                <ul className="space-y-0.5">
                  {items.map((s) => {
                    const on = s.sectionId === picked?.sectionId && s.examSubjectId === picked?.examSubjectId;
                    return (
                      <li key={`${s.sectionId}:${s.examSubjectId}`}>
                        <Link
                          href={`/admin/exams/${examId}/marks?section=${s.sectionId}&subject=${s.examSubjectId}`}
                          aria-current={on ? "page" : undefined}
                          className={cn("flex justify-between gap-2 rounded-md px-2 py-1 text-sm", on ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
                        >
                          <span>{name(s.subject)}</span>
                          <span className={cn("text-xs tabular-nums", on ? "" : "text-muted-foreground")}>{t("entered", { n: s.entered })}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <Card className="min-w-0">
            {!sheet ? (
              <CardContent className="pt-6">
                <p className="text-sm text-muted-foreground" id="pick-sheet">{t("pick")}</p>
              </CardContent>
            ) : (
              <>
                <CardHeader>
                  <CardTitle className="text-base" id="sheet-title">
                    {name(sheet.section.class)} ({sheet.section.name}) · {name(sheet.examSubject.subject)} <span className="font-mono text-sm font-normal text-muted-foreground">{sheet.examSubject.subject.code}</span>
                  </CardTitle>
                  {list.exam.marksLocked && <p className="text-sm text-muted-foreground">{t("lockedHint")}</p>}
                </CardHeader>
                <CardContent className="space-y-3">
                  {sheet.students.length === 0 ? (
                    <p className="text-sm text-muted-foreground" id="no-students">{t("noStudents")}</p>
                  ) : (
                    <MarkSheetForm
                      key={`${sheet.section.id}:${sheet.examSubject.id}`}
                      action={saveMarksAction.bind(null, examId, sheet.section.id, sheet.examSubject.id)}
                      students={sheet.students.map((s) => ({ enrollmentId: s.enrollmentId, roll: s.roll, name: name(s), studentCode: s.studentCode, left: s.left, irregular: s.irregular, mark: s.mark }))}
                      split={sheet.examSubject.split}
                      locked={sheet.exam.marksLocked}
                    />
                  )}
                  <p className="text-xs text-muted-foreground">{t("hint")}</p>
                  {!sheet.exam.marksLocked && sheet.students.length > 0 && (
                    <ExcelImport
                      key={`x${sheet.section.id}:${sheet.examSubject.id}`}
                      bn={bn}
                      templateHref={`/api/templates/marks/${sheet.examSubject.id}?exam=${examId}&section=${sheet.section.id}`}
                      previewAction={previewMarksUploadAction.bind(null, examId, sheet.section.id, sheet.examSubject.id)}
                      saveAction={saveMarksAction.bind(null, examId, sheet.section.id, sheet.examSubject.id)}
                    />
                  )}
                </CardContent>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
