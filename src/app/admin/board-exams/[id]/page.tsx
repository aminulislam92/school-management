// /admin/board-exams/12 — one irregular candidate: their details (the same form as adding),
// where the board's form stands, the school's fee (bill → the fee counter), the board's result.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { updateCandidateAction } from "@/server/board/board-actions";
import { boardSetup, candidateDetail, subjectsFor } from "@/server/board/candidates";
import { CandidateForm } from "../_components/candidate-form";
import { FeeCard, RemoveCard, ResultCard, StageCard } from "../_components/candidate-panel";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function CandidatePage(props: Props) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Candidate {...props} />
      </Suspense>
    </div>
  );
}

async function Candidate({ params, searchParams }: Props) {
  await requirePermission("student.write");
  await connection();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const c = await candidateDetail(sdb, id);
  if (!c) notFound();
  const setup = await boardSetup(sdb, c.exam);
  if (!setup) notFound();
  const t = await getTranslations("boardExams");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string } | null) => (x ? (bn ? x.nameBn : x.nameEn) : "");
  const sp = await searchParams;
  const s = c.enrollment.student;

  const initial = {
    kind: c.kind, examYear: String(c.examYear), prevYear: c.prevYear ? String(c.prevYear) : "", prevRoll: c.prevRoll ?? "", regNo: c.regNo ?? "", regSession: c.regSession ?? "",
    prevGpa: c.prevGpa ?? "", allSubjects: c.allSubjects && c.kind === "FAILED" ? "on" : "", subjectIds: c.subjects.map((x) => String(x.subject.id)),
    // their own list although their kind sits everything, or a subject of the old curriculum (T8.8)
    oldList: (!c.allSubjects && c.kind !== "FAILED") || c.subjects.some((x) => setup.subjects.find((s) => s.id === x.subject.id)?.old) ? "on" : "",
    sectionId: String(c.enrollment.sectionId), feeAmount: c.feeAmount, note: c.note ?? "",
  };
  return (
    <>
      <Link href={`/admin/board-exams?exam=${c.exam}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("backToList")}</Link>
      {sp.added === "1" && <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100" id="candidate-added">{t("added")}</p>}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold" id="candidate-name">{name(s)}</h1>
          <p className="text-sm text-muted-foreground">
            {t(`exams.${c.exam}`)} {c.examYear} · {t(`kinds.${c.kind}`)} · {s.studentCode} · {c.enrollment.section.name}-{c.enrollment.roll}
            {c.convertedFromRegular ? ` · ${t("wasRegular")}` : ""}
          </p>
        </div>
        <Link href={`/admin/students/${s.id}`} className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"><ExternalLink className="size-3.5" />{t("profile")}</Link>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
        <CandidateForm
          action={updateCandidateAction.bind(null, c.id)}
          mode="edit"
          sections={setup.sections}
          subjects={subjectsFor(setup, c.enrollment.groupId, s.religion)}
          fourthId={c.enrollment.optionalSubjectId}
          rules={setup.rules}
          initial={initial}
        />
        <div className="space-y-4">
          <StageCard id={c.id} stage={c.stage} />
          <FeeCard id={c.id} fee={c.fee} today={toDhakaYmd(new Date())} collectHref={`/admin/fees/collect?q=${encodeURIComponent(s.studentCode)}&e=${c.enrollment.id}`} />
          {(c.stage === "ADMIT_CARD" || c.stage === "RESULT") && <ResultCard id={c.id} passed={c.boardPassed} gpa={c.boardGpa} />}
          <RemoveCard id={c.id} exam={c.exam} />
        </div>
      </div>
    </>
  );
}
