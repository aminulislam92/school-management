// /admin/homework/[id] — one homework (T15.7): change it, its file (a PDF or a picture, private),
// take it back; who handed it in (T15.8). Only someone who may plan its section and subject (a teacher: their own).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { CancelHomework, HomeworkChecks, HomeworkFile, HomeworkForm } from "@/components/homework/homework-forms";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { getHomework, homeworkRoster } from "@/server/lessons/homework";
import { cancelHomeworkAction, removeHomeworkFileAction, saveHomeworkAction, saveHomeworkChecksAction } from "@/server/lessons/homework-actions";
import { signedFileUrl } from "@/server/storage/signed-url";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function HomeworkOnePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-2xl" />}>
      <One params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function One({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const user = await requirePermission("lessonPlan.write");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const { sdb } = await getSchoolDb();
  const h = await getHomework(sdb, user, id);
  if (!h) notFound();
  await connection(); // the file's signed link uses the current time
  const t = await getTranslations("homework");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const isNew = (await searchParams).new === "1";
  const active = h.status === "ACTIVE";
  const roster = active ? await homeworkRoster(sdb, h) : [];
  const ticked = roster.filter((r) => r.done !== null).length;

  return (
    <div className="max-w-2xl space-y-6">
      <Link href="/admin/homework" className={buttonVariants({ variant: "ghost", size: "sm" })}><ArrowLeft className="size-4" />{t("back")}</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{h.title}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{name(h.subject)} — {name(h.section.class)} {h.section.name}</span>
          <span>· {t("givenOn", { date: format.dateTime(h.createdAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) })}</span>
          {!active && <Badge variant="outline">{t("cancelled")}</Badge>}
        </p>
        {isNew && active && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="homework-given">{t("given")}</p>}
      </div>
      {active ? (
        <>
          <Card>
            <CardContent className="pt-6">
              <HomeworkForm action={saveHomeworkAction} id={h.id} saved={{ title: h.title, details: h.details ?? "", dueDate: h.dueDate.toISOString().slice(0, 10) }} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">{t("fileTitle")}</CardTitle></CardHeader>
            <CardContent>
              <HomeworkFile homeworkId={h.id} url={h.fileKey ? signedFileUrl(h.fileKey) : null} remove={removeHomeworkFileAction.bind(null, h.id)} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("checks.title")}</CardTitle>
              <p className="text-sm text-muted-foreground">
                {ticked ? t("checks.summary", { done: roster.filter((r) => r.done).length, of: roster.length }) : t("checks.hint")}
              </p>
            </CardHeader>
            <CardContent>
              {roster.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("checks.noStudents")}</p>
              ) : (
                <HomeworkChecks
                  action={saveHomeworkChecksAction.bind(null, h.id)}
                  roster={roster.map((r) => ({ enrollmentId: r.enrollmentId, roll: r.roll, name: bn ? r.student.nameBn : r.student.nameEn, code: r.student.studentCode, done: r.done }))}
                />
              )}
            </CardContent>
          </Card>
          <CancelHomework cancel={cancelHomeworkAction.bind(null, h.id)} />
        </>
      ) : (
        <Card>
          <CardContent className="space-y-2 pt-6 text-sm">
            <p className="whitespace-pre-line">{h.details}</p>
            <p className="text-muted-foreground">{t("fields.dueDate")}: {format.dateTime(h.dueDate, { dateStyle: "medium", timeZone: "UTC" })}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
