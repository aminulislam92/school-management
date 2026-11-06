// /admin/notices — the school's notices (ADMIN, US-8.1, T5.12): drafts and published, newest first.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Paperclip, Plus } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toEnglishDigits } from "@/lib/bangla";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { personName } from "@/server/fees/reports";
import { listNotices } from "@/server/notices/notices";
import { audienceText } from "./_components/audience";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const STATUSES = ["all", "draft", "published"] as const;

export default async function NoticesPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("notices");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <Link href="/admin/notices/new" className={buttonVariants()} id="new-notice"><Plus className="size-4" />{t("new")}</Link>
      </div>
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-5xl" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("notice.manage");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("notices");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const sp = await searchParams;
  const status = (STATUSES as readonly string[]).includes(one(sp.status)) ? (one(sp.status) as (typeof STATUSES)[number]) : "all";
  const page = Math.max(1, Number(toEnglishDigits(one(sp.page))) || 1);
  const r = await listNotices(sdb, status, page);
  const href = (s: string, p = 1) => `/admin/notices?${new URLSearchParams({ ...(s !== "all" ? { status: s } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;
  return (
    <div className="max-w-5xl space-y-4">
      {one(sp.deleted) && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("deleted")}</p>}
      <div className="flex gap-1" id="notice-status">
        {STATUSES.map((s) => (
          <Link key={s} href={href(s)} className={cn(buttonVariants({ variant: s === status ? "secondary" : "ghost", size: "sm" }))}>{t(`statuses.${s}`)}</Link>
        ))}
      </div>
      {r.rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="notices-empty">{t("none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="notices-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("titleField")}</TableHead>
                <TableHead>{t("audience")}</TableHead>
                <TableHead>{t("state")}</TableHead>
                <TableHead>{t("by")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.rows.map((n) => (
                <TableRow key={n.id}>
                  <TableCell className="max-w-md">
                    <Link href={`/admin/notices/${n.id}`} className="font-medium underline-offset-4 hover:underline">{n.title}</Link>
                    {n.attachmentUrl && <Paperclip className="ml-1 inline size-3.5 text-muted-foreground" aria-label={t("hasPdf")} />}
                  </TableCell>
                  <TableCell className="text-sm">{audienceText(n, t, bn)}</TableCell>
                  <TableCell>
                    {n.publishedAt ? (
                      <span className="text-sm">{t("publishedOn", { when: format.dateTime(n.publishedAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) })}</span>
                    ) : (
                      <Badge variant="outline">{t("draft")}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{personName(n.createdBy)[bn ? "nameBn" : "nameEn"]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {r.pages > 1 && (
        <div className="flex items-center gap-2 text-sm">
          {page > 1 && <Link href={href(status, page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft className="size-4" />{t("prev")}</Link>}
          <span className="tabular-nums">{t("page", { page, pages: r.pages })}</span>
          {page < r.pages && <Link href={href(status, page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("next")}<ChevronRight className="size-4" /></Link>}
        </div>
      )}
    </div>
  );
}
