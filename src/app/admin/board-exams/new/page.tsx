// /admin/board-exams/new?exam=SSC&q=…&student=… — put a student on the irregular list: find them
// among the board class's students of any year (Student ID, mobile, roll, name), then fill in the
// board's details. A student who was never in this school is admitted first (the admission form).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { addCandidateAction } from "@/server/board/board-actions";
import { defaultExamYear, parseCandidateParams } from "@/server/board/board-query";
import { boardSetup, findForBoard, startingFee, studentForBoard, subjectsFor } from "@/server/board/candidates";
import { CandidateForm } from "../_components/candidate-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function NewCandidatePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="max-w-4xl space-y-4">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <NewCandidate searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewCandidate({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("student.write");
  await connection();
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("boardExams");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const sp = await searchParams;
  const { exam, q } = parseCandidateParams(sp);
  const setup = await boardSetup(sdb, exam);
  const back = (
    <Link href={`/admin/board-exams?exam=${exam}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("backToList")}</Link>
  );
  if (!setup) return <>{back}<p className="rounded-md bg-muted p-4 text-sm">{t(`noClass.${exam}`)}</p></>;
  if (!setup.session) return <>{back}<p className="rounded-md bg-muted p-4 text-sm">{t("noSession")}</p></>;

  const studentId = Number(Array.isArray(sp.student) ? sp.student[0] : sp.student);
  const student = Number.isInteger(studentId) && studentId > 0 ? await studentForBoard(sdb, setup, studentId) : null;

  if (student) {
    const subjects = subjectsFor(setup, student.last.groupId, student.religion);
    const initial = { kind: "FAILED", examYear: String(defaultExamYear(toDhakaYmd(new Date()))), prevYear: String(defaultExamYear(toDhakaYmd(new Date())) - 1), feeAmount: startingFee(setup, "FAILED", false, 0) };
    return (
      <>
        <Link href={`/admin/board-exams/new?exam=${exam}&q=${encodeURIComponent(q)}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("pickAnother")}</Link>
        <div>
          <h1 className="text-2xl font-semibold">{t("addTitle", { exam: t(`exams.${exam}`) })}</h1>
          <p className="text-sm text-muted-foreground" id="picked-student">
            {name(student)} · {student.studentCode} · {t("lastIn", { cls: name(setup.cls), session: student.last.session.name })}
            {student.fatherName ? ` · ${t("father")}: ${student.fatherName}` : ""}
          </p>
        </div>
        <CandidateForm
          action={addCandidateAction.bind(null, exam, student.id)}
          mode="add"
          sections={setup.sections}
          subjects={subjects}
          fourthId={student.last.optionalSubjectId}
          rules={setup.rules}
          initial={initial}
        />
      </>
    );
  }

  const found = q ? await findForBoard(sdb, setup, q) : [];
  return (
    <>
      {back}
      <div>
        <h1 className="text-2xl font-semibold">{t("addTitle", { exam: t(`exams.${exam}`) })}</h1>
        <p className="max-w-[70ch] text-sm text-muted-foreground">{t("findHint", { cls: name(setup.cls) })}</p>
      </div>
      <form className="flex max-w-xl gap-2" id="find-student">
        <input type="hidden" name="exam" value={exam} />
        <input name="q" defaultValue={q} placeholder={t("searchHint")} autoFocus className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-3 text-sm" />
        <button type="submit" className={buttonVariants()}><Search className="size-4" />{t("find")}</button>
      </form>
      {q && found.length === 0 && <p className="text-sm text-muted-foreground" id="found-none">{t("foundNone", { cls: name(setup.cls) })}</p>}
      {found.length > 0 && (
        <ul className="divide-y rounded-lg border" id="found-list">
          {found.map((s) => (
            <li key={s.studentId} className="flex flex-wrap items-center gap-3 p-3" data-found={s.studentCode}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{name(s)} <span className="font-mono text-xs text-muted-foreground">{s.studentCode}</span></p>
                <p className="text-xs text-muted-foreground">
                  {t("lastIn", { cls: name(setup.cls), session: s.lastSession })} · {s.lastSection}-{s.lastRoll}{s.fatherName ? ` · ${t("father")}: ${s.fatherName}` : ""}
                </p>
              </div>
              {s.can === "add" || s.can === "convert" ? (
                <Link href={`/admin/board-exams/new?exam=${exam}&q=${encodeURIComponent(q)}&student=${s.studentId}`} className={buttonVariants({ size: "sm" })} data-pick={s.studentCode}>
                  {t(s.can === "add" ? "pick" : "pickConvert")}
                </Link>
              ) : (
                <span className="text-xs text-muted-foreground" data-cannot={s.can}>{t(`cannot.${s.can}`)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        {t("notInSystem")} <Link href="/admin/students/new" className="underline underline-offset-4">{t("admitFirst")}</Link>
      </p>
    </>
  );
}
