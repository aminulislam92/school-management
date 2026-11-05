// /admin/results?session=3 — processed results to review and publish (US-7.5).
// The admin sees every class; a class teacher sees only the classes they are class teacher of
// (and inside, only their own section).
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Filter, Settings2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/dal";
import { publishState } from "@/server/results/publish-time";
import { reviewBatches } from "@/server/results/review";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function ResultsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("resultReview");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-4xl" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("result.review");
  const t = await getTranslations("resultReview");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const sessions = await sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true } });
  if (sessions.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSessions")}</p>;
  const sp = await searchParams;
  const session = sessions.find((s) => s.id === Number(one(sp.session))) ?? sessions[0];
  const batches = await reviewBatches(sdb, user, session.id);
  await connection();
  const now = new Date();
  const when = (d: Date | null) => (d ? format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) : "—");

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <form action="/admin/results" className="flex items-end gap-2">
          <div className="space-y-1">
            <label htmlFor="r-session" className="block text-xs text-muted-foreground">{t("session")}</label>
            <select key={session.id} id="r-session" name="session" defaultValue={session.id} className={selectClass}>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="outline">
            <Filter className="size-4" />
            {t("show")}
          </Button>
        </form>
        {can(user.roles, "result.process") && (
          <Link href={`/admin/results/process?session=${session.id}`} className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">
            <Settings2 className="size-4" />
            {t("toProcess")}
          </Link>
        )}
      </div>

      {batches.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="no-batches">{t("noBatches")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="review-batches">
            <TableHeader>
              <TableRow>
                <TableHead>{t("class")}</TableHead>
                <TableHead>{t("result")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                <TableHead className="text-right">{t("passed")}</TableHead>
                <TableHead>{t("processedAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.map((b) => (
                <TableRow key={b.id} data-batch={b.id}>
                  <TableCell className="font-medium">{bn ? b.class.nameBn : b.class.nameEn}</TableCell>
                  <TableCell>
                    <Link href={`/admin/results/${b.id}`} className="underline-offset-4 hover:underline">
                      {b.kind === "FINAL" ? t("final") : b.exam?.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {(() => {
                      const st = publishState(b, now);
                      return (
                        <>
                          <Badge variant={st === "PUBLISHED" ? "default" : st === "SCHEDULED" ? "outline" : "secondary"}>{t(`statuses.${st}`)}</Badge>
                          {st === "SCHEDULED" && <div className="text-xs text-muted-foreground">{when(b.publishedAt)}</div>}
                        </>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{t("passedOf", { passed: b.passed, n: b.students })}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{when(b.processedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
