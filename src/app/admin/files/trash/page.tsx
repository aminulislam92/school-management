// /admin/files/trash — deleted files (T18.4): 30 days here (still counting toward the plan's
// storage), then the nightly job deletes them for good. Restore puts a file back where it was if
// that place is still empty; "delete for good" frees the space now. Only the kinds the person may
// see (file-access.ts); private and public files alike are shown through signed addresses.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { cn } from "cn";
import { AllCheck, BulkFiles, RowCheck, TrashRowButtons } from "@/components/files/file-buttons";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { visibleKinds } from "@/server/files/file-access";
import { listTrash } from "@/server/files/manager";
import { sizeParts } from "@/server/files/quota-rules";
import { daysLeft } from "@/server/files/trash";
import { schoolFeatures } from "@/server/school/plan-access";
import { signedFileUrl } from "@/server/storage/signed-url";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const DONE = ["restored", "restoredSome", "restoredUnused", "purged", "restoredMany", "purgedMany", "notFound"] as const;

export default async function TrashPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("files");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/files" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"><ArrowLeft className="size-4" />{t("title")}</Link>
        <h1 className="text-2xl font-semibold">{t("trashTitlePage")}</h1>
        <p className="text-sm text-muted-foreground">{t("trashHint", { days: 30 })}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Trash searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Trash({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("file.manage");
  await connection(); // signed addresses, days left
  const { school, sdb } = await getSchoolDb();
  const t = await getTranslations("files");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const sp = await searchParams;
  const done = (DONE as readonly string[]).includes(String(sp.done)) ? String(sp.done) : null;
  const doneN = Math.max(0, Number(sp.n) || 0);
  const doneU = Math.max(0, Number(sp.u) || 0);
  const pageAsked = Number(sp.page);
  const visible = visibleKinds(user.roles, await schoolFeatures(school.id));
  const list = await listTrash(sdb, school.id, visible, Number.isInteger(pageAsked) && pageAsked > 0 ? pageAsked : 1, bn);
  const now = new Date();
  const size = (bytes: number) => {
    if (bytes < 1024 * 1024) return t("kb", { n: Math.max(1, Math.round(bytes / 1024)) });
    const p = sizeParts(bytes);
    return `${format.number(p.n, { maximumFractionDigits: 1 })} ${p.unit}`;
  };
  const href = (page: number) => (page > 1 ? `/admin/files/trash?page=${page}` : "/admin/files/trash");

  return (
    <div className="max-w-6xl space-y-4">
      {done && (
        <p role="status" id="trash-done" data-done={done} className={cn("rounded-md border px-3 py-2 text-sm", done === "notFound" ? "border-destructive/50 text-destructive" : done === "restoredUnused" || done === "restoredSome" || (done === "restoredMany" && doneU > 0) ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200" : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200")}>
          {t(`done.${done}`, { n: doneN, u: doneU })}
        </p>
      )}
      <p className="text-sm tabular-nums text-muted-foreground" id="trash-count">
        {list.total === 0 ? t("trashEmpty") : t("trashSummary", { total: list.total, size: size(list.bytes) })}
      </p>
      {list.files.length > 0 && (
        <BulkFiles key={list.files.map((f) => f.id).join("-")} mode="trash" back={href(list.page)} items={list.files.map((f) => ({ key: f.key, name: f.name, uses: [] }))}>
        <div className="overflow-x-auto rounded-md border">
          <Table id="trash-table">
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"><AllCheck /></TableHead>
                <TableHead className="w-16">{t("preview")}</TableHead>
                <TableHead>{t("file")}</TableHead>
                <TableHead>{t("wasUsedIn")}</TableHead>
                <TableHead className="text-right">{t("size")}</TableHead>
                <TableHead>{t("deleted")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.files.map((f) => {
                const url = signedFileUrl(f.key);
                const left = daysLeft(f.deletedAt, now);
                return (
                  <TableRow key={f.id} className="align-top" data-kind={f.kind}>
                    <TableCell className="pt-4"><RowCheck fileKey={f.key} name={f.name} /></TableCell>
                    <TableCell>
                      {url ? (
                        <a href={url} target="_blank" rel="noopener noreferrer" className="block size-12 overflow-hidden rounded border bg-muted" title={t("open")}>
                          {f.contentType.startsWith("image/") ? (
                            // eslint-disable-next-line @next/next/no-img-element -- a signed, short-lived address
                            <img src={url} alt={f.name} loading="lazy" className="size-full object-cover opacity-70" />
                          ) : (
                            <span className="flex size-full items-center justify-center"><FileText className="size-5 text-muted-foreground" /></span>
                          )}
                        </a>
                      ) : (
                        <span className="block size-12 rounded border bg-muted" />
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      <div className="font-medium">{t(`kinds.${f.kind}`)}</div>
                      <div className="max-w-56 truncate font-mono text-xs text-muted-foreground" title={f.name}>{f.name}</div>
                      {f.pair && <div className="text-xs text-muted-foreground">{t("withPair")}</div>}
                    </TableCell>
                    <TableCell className="min-w-48 text-sm">
                      {f.was.length === 0 ? (
                        <span className="text-muted-foreground">{t("wasUnused")}</span>
                      ) : (
                        <ul className="space-y-0.5">{f.was.map((w, i) => <li key={i}>{w.label ? `${t(`places.${w.place}`)}: ${w.label}` : t(`places.${w.place}`)}</li>)}</ul>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">{size(f.bytes)}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      {format.dateTime(f.deletedAt, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" })}
                      <div className="text-muted-foreground">{f.deletedBy ?? t("unknownUploader")}</div>
                      <div className={left <= 3 ? "text-destructive" : "text-muted-foreground"}>{t("daysLeft", { n: left })}</div>
                    </TableCell>
                    <TableCell>
                      <TrashRowButtons fileKey={f.key} back={href(list.page)} name={f.name} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        </BulkFiles>
      )}
      {list.pages > 1 && (
        <div className="flex items-center gap-2 text-sm" id="trash-pages">
          {list.page > 1 && <Link href={href(list.page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft className="size-4" />{t("prev")}</Link>}
          <span className="tabular-nums">{t("page", { page: list.page, pages: list.pages })}</span>
          {list.page < list.pages && <Link href={href(list.page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("next")}<ChevronRight className="size-4" /></Link>}
        </div>
      )}
    </div>
  );
}
