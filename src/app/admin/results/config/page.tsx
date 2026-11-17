// /admin/results/config?session=3&class=9 — how each class's final result is worked out
// (ADMIN, US-7.4): annual only, or weighted over several exams; and the grade scale.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { Level } from "@prisma/client";
import { ArrowLeft, Scale, TriangleAlert } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { configOverview } from "@/server/results/config";
import { saveResultConfigAction } from "@/server/results/config-actions";
import { pickScale } from "@/server/results/scale-schema";
import { ConfigForm } from "./config-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const num = (v: string | string[] | undefined) => Number(Array.isArray(v) ? v[0] : v);

export default async function ResultConfigPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("resultConfig");
  return (
    <div className="space-y-6">
      <Link href="/admin/exams" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <Link href="/admin/results/scales" className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline" id="to-scales">
          <Scale className="size-4" />
          {t("toScales")}
        </Link>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Config searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Config({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("result.process");
  const t = await getTranslations("resultConfig");
  const bn = (await getLocale()) === "bn";
  const format = await getFormatter();
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const { sdb } = await getSchoolDb();
  const sessions = await sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } });
  if (sessions.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSessions")}</p>;
  const sp = await searchParams;
  const session = sessions.find((s) => s.id === num(sp.session)) ?? sessions[0];
  const o = (await configOverview(sdb, session.id))!;
  const cls = o.classes.find((c) => c.id === num(sp.class));
  const examName = (c: (typeof o.classes)[number], id: number) => c.exams.find((e) => e.id === id)?.name ?? "?";
  const summary = (c: (typeof o.classes)[number]) =>
    !c.config ? null : c.config.method === "FINAL_ONLY" ? t("summaryFinal", { exam: examName(c, c.config.finalExamId ?? 0) }) : c.config.weights.map((w) => `${examName(c, w.examId)} ${format.number(w.weight)}%`).join(" + ");
  const href = (classId?: number) => `/admin/results/config?session=${session.id}${classId ? `&class=${classId}` : ""}`;

  return (
    <div className="max-w-6xl space-y-4">
      <nav aria-label={t("session")} className="flex flex-wrap gap-1">
        {sessions.map((s) => (
          <Link key={s.id} href={`/admin/results/config?session=${s.id}`} aria-current={s.id === session.id ? "page" : undefined} className={cn("rounded-md border px-3 py-1 text-sm", s.id === session.id ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {s.name}
          </Link>
        ))}
      </nav>
      <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
        <div className="overflow-x-auto rounded-md border">
          <Table id="config-list">
            <TableHeader>
              <TableRow>
                <TableHead>{t("class")}</TableHead>
                <TableHead>{t("method")}</TableHead>
                <TableHead>{t("exams")}</TableHead>
                <TableHead>{t("scale")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {o.classes.map((c) => (
                <TableRow key={c.id} data-class={c.id} className={c.id === cls?.id ? "bg-muted/60" : undefined}>
                  <TableCell>
                    <Link href={href(c.id)} className="font-medium hover:underline">{name(c)}</Link>
                    {c.processed && <TriangleAlert className="ml-1 inline size-3.5 text-amber-600" aria-label={t("processedShort")} />}
                  </TableCell>
                  <TableCell className="text-sm">{c.config ? t(`methods.${c.config.method}`) : <Badge variant="outline">{t("notSet")}</Badge>}</TableCell>
                  <TableCell className="max-w-72 text-sm whitespace-normal">{summary(c) ?? (c.exams.length === 0 ? <span className="text-muted-foreground">{t("noExams")}</span> : "—")}</TableCell>
                  <TableCell className="text-sm">{c.config ? o.scales.find((s) => s.id === c.config!.gradeScaleId)?.name : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <Card className="h-fit">
          {!cls ? (
            <CardContent className="pt-6 text-sm text-muted-foreground" id="pick-class">{t("pick")}</CardContent>
          ) : (
            <>
              <CardHeader>
                <CardTitle className="text-base" id="config-title">{t("formTitle", { class: name(cls), session: session.name })}</CardTitle>
                {cls.processed && (
                  <p className="flex items-center gap-1 text-sm text-amber-700 dark:text-amber-400" id="processed-warning">
                    <TriangleAlert className="size-4" />
                    {t("processedWarning")}
                  </p>
                )}
              </CardHeader>
              <CardContent>
                {cls.exams.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("noExamsForClass")} <Link href="/admin/exams/new" className="underline">{t("makeExam")}</Link>
                  </p>
                ) : (
                  <ConfigForm
                    key={cls.id}
                    action={saveResultConfigAction.bind(null, session.id, cls.id)}
                    exams={cls.exams.map((e) => ({ id: e.id, name: e.name }))}
                    scales={o.scales.map((s) => ({ id: s.id, name: s._count.items > 0 ? s.name : `${s.name} (${t("commentOnly")})` }))}
                    others={o.classes.filter((c) => c.id !== cls.id).map((c) => ({ id: c.id, name: name(c) }))}
                    classNames={Object.fromEntries(o.classes.map((c) => [c.id, name(c)]))}
                    initial={cls.config ?? { method: cls.exams.length > 1 ? "WEIGHTED" : "FINAL_ONLY", finalExamId: cls.exams.find((e) => e.type === "ANNUAL")?.id ?? null, gradeScaleId: pickScale(o.scales, cls.level as Level)?.id ?? 0, weights: [] }}
                  />
                )}
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
