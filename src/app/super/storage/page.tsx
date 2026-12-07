// /super/storage — every school's file storage (T18.5, SUPER_ADMIN): used against the plan's limit
// (the trash counts), who is near (80%) or at the limit, and the space unused files and the trash
// take — what a school could free in its file manager. Filter: all / near the limit.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/server/auth/dal";
import { sizeParts } from "@/server/files/quota-rules";
import { storageBySchool } from "@/server/super/storage";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SuperStoragePage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("superStorage");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Storage searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Storage({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("super.manage");
  await connection(); // the running subscriptions ("now")
  const t = await getTranslations("superStorage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const near = (await searchParams).show === "near";
  const { schools, totals } = await storageBySchool();
  const rows = near ? schools.filter((s) => s.level === "warn" || s.level === "full") : schools;
  const size = (bytes: number) => {
    if (bytes === 0) return "—";
    if (bytes < 1024 * 1024) return t("kb", { n: Math.max(1, Math.round(bytes / 1024)) });
    const p = sizeParts(bytes);
    return `${format.number(p.n, { maximumFractionDigits: 1 })} ${p.unit}`;
  };
  const limit = (mb: number | null) => (mb === null ? t("noLimit") : mb >= 1024 ? `${format.number(mb / 1024, { maximumFractionDigits: 1 })} GB` : `${format.number(mb)} MB`);
  const tiles = [
    { k: "used", v: size(totals.used) },
    { k: "files", v: format.number(totals.files) },
    { k: "trash", v: size(totals.trash) },
    { k: "unused", v: size(totals.unused) },
    { k: "near", v: format.number(totals.near) },
  ] as const;

  return (
    <div className="max-w-6xl space-y-4">
      <div className="grid gap-2 sm:grid-cols-5" id="storage-totals">
        {tiles.map((x) => (
          <Card key={x.k} data-tile={x.k} className={x.k === "near" && totals.near > 0 ? "border-amber-300 dark:border-amber-800" : undefined}>
            <CardContent className="py-3">
              <div className="text-xs text-muted-foreground">{t(`tiles.${x.k}`)}</div>
              <div className="text-lg font-semibold tabular-nums">{x.v}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex gap-3 text-sm" id="storage-filter">
        <Link href="/super/storage" className={cn("underline-offset-4", !near ? "font-semibold" : "text-muted-foreground hover:underline")}>{t("all", { n: schools.length })}</Link>
        <Link href="/super/storage?show=near" className={cn("underline-offset-4", near ? "font-semibold" : "text-muted-foreground hover:underline")}>{t("nearOnly", { n: totals.near })}</Link>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground" id="storage-none">{near ? t("noneNear") : t("none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="storage-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("school")}</TableHead>
                <TableHead>{t("plan")}</TableHead>
                <TableHead className="min-w-48">{t("used")}</TableHead>
                <TableHead className="text-right">{t("files")}</TableHead>
                <TableHead className="text-right">{t("trash")}</TableHead>
                <TableHead className="text-right">{t("unused")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((s) => {
                const pct = Math.min(100, Math.round(s.share * 100));
                return (
                  <TableRow key={s.id} data-school={s.code} data-level={s.level}>
                    <TableCell>
                      <Link href={`/super/schools/${s.id}`} className="font-medium underline-offset-4 hover:underline">{bn ? s.nameBn : s.nameEn}</Link>
                      <div className="font-mono text-xs text-muted-foreground">{s.code}{s.status !== "ACTIVE" && ` · ${s.status}`}</div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {s.plan ?? <span className="text-muted-foreground">{t("noPlan")}</span>}
                      <div className="text-xs text-muted-foreground">{limit(s.limitMb)}</div>
                    </TableCell>
                    <TableCell className="text-sm">
                      <div className="flex items-center justify-between gap-2 tabular-nums">
                        <span>{size(s.used)}</span>
                        {s.limitMb !== null && <span className={cn("text-xs", s.level === "full" ? "font-semibold text-destructive" : s.level === "warn" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>{format.number(Math.round(s.share * 100))}%</span>}
                      </div>
                      {s.limitMb !== null && (
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                          <div className={cn("h-full rounded-full", s.level === "full" ? "bg-destructive" : s.level === "warn" ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
                        </div>
                      )}
                      {s.level === "full" && <Badge variant="destructive" className="mt-1">{t("fullBadge")}</Badge>}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{format.number(s.files)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{size(s.trash)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {size(s.unused.bytes)}
                      {s.unused.count > 0 && <div className="text-xs text-muted-foreground">{t("unusedCount", { n: s.unused.count })}</div>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("note")}</p>
    </div>
  );
}
