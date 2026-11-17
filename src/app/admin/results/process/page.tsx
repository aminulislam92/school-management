// /admin/results/process?session=3&class=9&what=final|<examId> — process results (ADMIN, US-7.5):
// pick the class and what (the final result, or one exam), see whose marks are still missing,
// then process. Lists the class's result batches, each linking to its review page (T4.9).
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Filter } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { configOverview } from "@/server/results/config";
import { publishState } from "@/server/results/publish-time";
import { listBatches, processReadiness, type ProcessTarget } from "@/server/results/process";
import { processResultsAction } from "@/server/results/process-actions";
import { ProcessButton } from "./process-button";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function ProcessPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("resultProcess");
  return (
    <div className="space-y-6">
      <Link href="/admin/exams" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Process searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Process({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("result.process");
  const t = await getTranslations("resultProcess");
  const tr = await getTranslations("admissionForm.religions");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const { sdb } = await getSchoolDb();
  const sessions = await sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true } });
  if (sessions.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSessions")}</p>;
  const sp = await searchParams;
  const session = sessions.find((s) => s.id === Number(one(sp.session))) ?? sessions[0];
  const o = (await configOverview(sdb, session.id))!;
  const classes = o.classes.filter((c) => c.exams.length > 0);
  const cls = classes.find((c) => c.id === Number(one(sp.class))) ?? classes[0];
  const what = one(sp.what) || "final";
  const examId = what === "final" ? undefined : Number(what);
  const target: ProcessTarget | null = cls ? { sessionId: session.id, classId: cls.id, kind: examId ? "EXAM" : "FINAL", examId } : null;
  const [ready, batches] = target ? await Promise.all([processReadiness(sdb, target), listBatches(sdb, session.id, cls!.id)]) : [null, []];
  const current = batches.find((b) => (examId ? b.kind === "EXAM" && b.examId === examId : b.kind === "FINAL"));
  await connection();
  const now = new Date();
  const when = (d: Date | null) => (d ? format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) : "—");

  return (
    <div className="max-w-5xl space-y-4">
      <form action="/admin/results/process" className="flex flex-wrap items-end gap-2" id="target-form">
        <div className="space-y-1">
          <label htmlFor="p-session" className="block text-xs text-muted-foreground">{t("session")}</label>
          <select key={session.id} id="p-session" name="session" defaultValue={session.id} className={selectClass}>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="p-class" className="block text-xs text-muted-foreground">{t("class")}</label>
          <select key={cls?.id ?? 0} id="p-class" name="class" defaultValue={cls?.id} className={selectClass}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{name(c)}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="p-what" className="block text-xs text-muted-foreground">{t("what")}</label>
          <select key={`${cls?.id}:${what}`} id="p-what" name="what" defaultValue={what} className={selectClass}>
            <option value="final">{t("final")}</option>
            {cls?.exams.map((e) => (
              <option key={e.id} value={e.id}>{t("examOnly", { exam: e.name })}</option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline">
          <Filter className="size-4" />
          {t("show")}
        </Button>
      </form>

      {!cls || !target ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noExams")}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="text-base" id="target-title">
                {name(cls)} · {session.name} · {examId ? cls.exams.find((e) => e.id === examId)?.name : t("final")}
              </CardTitle>
              {ready?.ok && <p className="text-sm text-muted-foreground">{t(`methods.${ready.method}`, { exams: Object.values(ready.examNames).join(" + ") })}</p>}
            </CardHeader>
            <CardContent className="space-y-4">
              {!ready?.ok ? (
                <p role="alert" className="text-sm text-destructive" id="not-ready">
                  {t(`errors.${ready?.error ?? "class"}`, { n: 0 })}{" "}
                  {ready?.error === "noConfig" && <Link href={`/admin/results/config?session=${session.id}&class=${cls.id}`} className="underline">{t("toConfig")}</Link>}
                </p>
              ) : (
                <>
                  <p className="text-sm">{t("students", { n: ready.students })}</p>
                  {ready.missing.length === 0 ? (
                    <p className="text-sm text-emerald-700 dark:text-emerald-400" id="all-entered">{t("allEntered")}</p>
                  ) : (
                    <div className="space-y-1" id="missing">
                      <p className="text-sm font-medium text-amber-700 dark:text-amber-400">{t("missingTitle")}</p>
                      <ul className="divide-y rounded-md border text-sm">
                        {ready.missing.map((m) => (
                          <li key={m.examSubjectId} className="flex justify-between gap-2 px-3 py-1.5">
                            <span>
                              {ready.examNames[m.examId]} · {bn ? m.subjectNameBn : m.subjectNameEn} <span className="font-mono text-xs text-muted-foreground">{m.subjectCode}</span>
                              {m.extra && <span className="ml-1 text-xs text-muted-foreground">({t("notCountedNoBlock")})</span>}
                            </span>
                            <span className="tabular-nums">{t("missingCount", { n: m.count })}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {ready.noReligion.length > 0 && (
                    <div className="space-y-1 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="no-religion">
                      <p className="font-medium">{t("noReligionTitle", { n: ready.noReligion.length })}</p>
                      <p>{t("noReligionHint")}</p>
                      <ul className="list-disc pl-5">
                        {ready.noReligion.map((s) => (
                          <li key={s.studentCode}>
                            {bn ? s.nameBn : s.nameEn} ({s.section} · {t("roll", { n: s.roll })}) — {tr(s.religion)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {current?.status === "PUBLISHED" ? (
                    <p className="text-sm text-muted-foreground" id="published-note">
                      {t("publishedNote")}{" "}
                      <Link href={`/admin/results/${current.id}`} className="underline">{t("toReview")}</Link>
                    </p>
                  ) : (
                    <ProcessButton key={`${cls.id}:${what}`} action={processResultsAction.bind(null, target)} missing={ready.missing.filter((m) => !m.extra).reduce((s, m) => s + m.count, 0)} again={!!current} />
                  )}
                </>
              )}
            </CardContent>
          </Card>

          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">{t("batches")}</CardTitle>
            </CardHeader>
            <CardContent>
              {batches.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noBatches")}</p>
              ) : (
                <Table id="batches">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("result")}</TableHead>
                      <TableHead className="text-right">{t("passed")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batches.map((b) => (
                      <TableRow key={b.id} data-batch={b.id}>
                        <TableCell className="text-sm">
                          <Link href={`/admin/results/${b.id}`} className="font-medium underline-offset-4 hover:underline">{b.kind === "FINAL" ? t("final") : b.exam?.name}</Link>{" "}
                          <Badge variant={b.status === "PUBLISHED" ? "default" : "secondary"}>{t(`statuses.${publishState(b, now)}`)}</Badge>
                          <div className="text-xs text-muted-foreground">{when(b.processedAt)}</div>
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{t("passedOf", { passed: b.passed, n: b.students })}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
