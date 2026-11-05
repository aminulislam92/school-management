// /admin/exams?session=3 — the exams of a session (ADMIN, US-7.1).
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Cog, Lock, Plus, Settings2 } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listExams } from "@/server/exams/exams";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ExamsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("exams");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/results/process" className={buttonVariants({ variant: "outline" })} id="to-result-process">
            <Cog className="size-4" />
            {t("resultProcess")}
          </Link>
          <Link href="/admin/results/config" className={buttonVariants({ variant: "outline" })} id="to-result-config">
            <Settings2 className="size-4" />
            {t("resultConfig")}
          </Link>
          <Link href="/admin/exams/new" className={buttonVariants()} id="new-exam">
            <Plus className="size-4" />
            {t("new")}
          </Link>
        </div>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full max-w-5xl" />}>
        <Exams searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Exams({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("exam.manage");
  const t = await getTranslations("exams");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const sessions = await sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } });
  const wanted = Number(one((await searchParams).session));
  const current = sessions.filter((s) => s.isCurrent).map((s) => s.id);
  const showing = sessions.some((s) => s.id === wanted) ? [wanted] : current.length ? current : sessions.slice(0, 1).map((s) => s.id);
  const exams = (await listExams(sdb)).filter((e) => showing.includes(e.session.id));
  const day = (ymd: string | null) => (ymd ? format.dateTime(new Date(`${ymd}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

  return (
    <div className="max-w-5xl space-y-3">
      <nav aria-label={t("session")} className="flex flex-wrap gap-1">
        {sessions.map((s) => (
          <Link key={s.id} href={`/admin/exams?session=${s.id}`} aria-current={showing.includes(s.id) ? "page" : undefined} className={cn("rounded-md border px-3 py-1 text-sm", showing.includes(s.id) ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {s.name}
            {s.type === "COLLEGE" ? ` (${t("college")})` : ""}
          </Link>
        ))}
      </nav>
      {exams.length === 0 ? (
        <p id="no-exams" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="exams">
            <TableHeader>
              <TableRow>
                <TableHead>{t("name")}</TableHead>
                <TableHead>{t("type")}</TableHead>
                <TableHead>{t("dates")}</TableHead>
                <TableHead>{t("classes")}</TableHead>
                <TableHead className="text-right">{t("subjects")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {exams.map((e) => (
                <TableRow key={e.id} data-exam={e.id}>
                  <TableCell>
                    <Link href={`/admin/exams/${e.id}`} className="font-medium hover:underline">{e.name}</Link>
                    {e.marksLocked && (
                      <Badge variant="secondary" className="ml-2">
                        <Lock className="size-3" />
                        {t("locked")}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{t(`types.${e.type}`)}</TableCell>
                  <TableCell className="text-sm whitespace-nowrap">{e.startDate || e.endDate ? `${day(e.startDate)} – ${day(e.endDate)}` : "—"}</TableCell>
                  <TableCell className="max-w-72 text-sm whitespace-normal">{e.classes.map((c) => (bn ? c.nameBn : c.nameEn)).join(", ")}</TableCell>
                  <TableCell className="text-right tabular-nums">{format.number(e.subjects)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
