// /admin/admission — online admission circulars (ADMIN / OFFICE_STAFF, T6.9): newest first,
// where each stands (draft, coming, open, closed), seats and applications.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { ExternalLink, Plus, Wallet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { overallPhase } from "@/server/admission/admission-schema";
import { listCirculars } from "@/server/admission/circulars";
import { PhaseBadge } from "./_components/phase-badge";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AdmissionPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("onlineAdmission");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/admission/payment" className={buttonVariants({ variant: "outline" })} id="pay-settings-link"><Wallet className="size-4" />{t("paySettings.title")}</Link>
          <Link href="/admission" target="_blank" className={buttonVariants({ variant: "outline" })}><ExternalLink className="size-4" />{t("seeOnSite")}</Link>
          <Link href="/admin/admission/new" className={buttonVariants()} id="new-circular"><Plus className="size-4" />{t("new")}</Link>
        </div>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full max-w-5xl" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("admission.manage");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("onlineAdmission");
  const format = await getFormatter();
  await connection();
  const now = new Date();
  const rows = await listCirculars(sdb);
  const deleted = (await searchParams).deleted;
  const day = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: "Asia/Dhaka" });
  return (
    <div className="max-w-5xl space-y-4">
      {deleted && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("deleted")}</p>}
      {rows.length === 0 ? (
        <div className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="circulars-empty">
          <p>{t("none")}</p>
          <Link href="/admin/admission/new" className={buttonVariants({ size: "sm", className: "mt-3" })}><Plus className="size-4" />{t("new")}</Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="circulars-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("titleField")}</TableHead>
                <TableHead>{t("dates")}</TableHead>
                <TableHead>{t("state")}</TableHead>
                <TableHead className="text-right">{t("seats")}</TableHead>
                <TableHead className="text-right">{t("applications")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id} data-circular={c.id}>
                  <TableCell className="max-w-sm whitespace-normal">
                    <Link href={`/admin/admission/${c.id}`} className="font-medium underline-offset-4 hover:underline">{c.title}</Link>
                    <div className="text-xs text-muted-foreground">{t("sessionN", { name: c.session.name })}</div>
                  </TableCell>
                  <TableCell className="text-sm">{day(c.applyFrom)} – {day(c.applyTo)}</TableCell>
                  <TableCell><PhaseBadge phase={overallPhase(c, c.classes, now)} /></TableCell>
                  <TableCell className="text-right tabular-nums">{format.number(c.seats)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Link href={`/admin/admission/${c.id}/applications`} className="underline-offset-4 hover:underline">{format.number(c.applications)}</Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
