// /admin/files — the school's file manager (T18.3): every uploaded file the person may see
// (each kind needs its own page's permission, src/server/files/file-access.ts), the storage used,
// filters (kind, used / unused, order), a search (file name, uploader, what it belongs to), a
// preview (pictures small in the list, a click opens the file) and where each file is used.
// T18.4: delete (an alert first when the file is in use), the trash (/admin/files/trash).
// T18.8–T18.10: replace a picture, shrink one or the ticked ones, big pictures and old unused files
// as filters, and a card to send every unused file to the trash at once.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, FileText, Filter, HardDrive, Trash2 } from "lucide-react";
import { AllCheck, BulkFiles, RowCheck, TrashFileButton } from "@/components/files/file-buttons";
import { ReplaceButton, ShrinkButton, UnusedButton } from "@/components/files/rework-buttons";
import { mayReplace, mayShrink } from "@/server/files/image-rules";
import { unusedFiles } from "@/server/files/rework";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { FILE_SIZES, FILE_SORTS, FILE_STATUSES, FILES_PAGE_SIZE, filesHref, isPublicKind, OLD_UNUSED_DAYS, parseFileQuery, visibleKinds } from "@/server/files/file-access";
import { kindCounts, listFiles } from "@/server/files/manager";
import { storageUse } from "@/server/files/quota";
import { sizeParts } from "@/server/files/quota-rules";
import { schoolFeatures } from "@/server/school/plan-access";
import { signedFileUrl } from "@/server/storage/signed-url";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const selectClass = "h-8 max-w-56 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function FilesPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("files");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-6xl" />}>
        <Files searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Files({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("file.manage");
  await connection(); // signed addresses and the running plan use the current time
  const { school, sdb } = await getSchoolDb();
  const t = await getTranslations("files");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const sp = await searchParams;
  const q = parseFileQuery(sp);
  const done = typeof sp.done === "string" && ["trashed", "trashedMany", "notFound", "shrunk", "trashedUnused"].includes(sp.done) ? sp.done : null;
  const doneN = Math.max(0, Number(sp.n) || 0);
  const doneU = Math.max(0, Number(sp.u) || 0); // shrunk: how many were already small
  const doneS = Math.max(0, Number(sp.s) || 0); // KB saved / freed
  const visible = visibleKinds(user.roles, await schoolFeatures(school.id));
  const [list, counts, use, inTrash, unused, oldUnused] = await Promise.all([
    listFiles(sdb, school.id, visible, q, bn),
    kindCounts(sdb, visible),
    storageUse(sdb),
    visible.length ? sdb.storedFile.count({ where: { deletedAt: { not: null }, kind: { in: visible } } }) : 0,
    unusedFiles(sdb, visible, null),
    unusedFiles(sdb, visible, OLD_UNUSED_DAYS),
  ]);
  const size = (bytes: number) => {
    if (bytes < 1024 * 1024) return t("kb", { n: Math.max(1, Math.round(bytes / 1024)) });
    const p = sizeParts(bytes);
    return `${format.number(p.n, { maximumFractionDigits: 1 })} ${p.unit}`;
  };
  const when = (d: Date) => format.dateTime(d, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" });
  const filtered = Boolean(q.kind || q.status !== "all" || q.size !== "all" || q.q || q.sort !== "new");
  const from = (list.page - 1) * FILES_PAGE_SIZE + 1;
  const pct = Math.min(100, Math.round(use.share * 100));
  const placeText = (u: { place: string; label: string }) => (u.label ? `${t(`places.${u.place}`)}: ${u.label}` : t(`places.${u.place}`));

  return (
    <div className="max-w-6xl space-y-4">
      {done && (
        <p role="status" id="files-done" data-done={done} className={cn("rounded-md border px-3 py-2 text-sm", done === "notFound" ? "border-destructive/50 text-destructive" : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200")}>
          {t(`done.${done}`, { n: doneN, u: doneU, size: size(doneS * 1024) })} {(done === "trashed" || done === "trashedMany" || done === "trashedUnused" || (done === "shrunk" && doneN > 0)) && <Link href="/admin/files/trash" className="underline">{t("openTrash")}</Link>}
        </p>
      )}
      <Card id="files-storage" data-level={use.level}>
        <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-sm">
          <span className="flex items-center gap-2 font-medium"><HardDrive className="size-4" />{use.limitBytes === null ? t("usedNoLimit", { used: size(use.used) }) : t("used", { used: size(use.used), limit: size(use.limitBytes), pct })}</span>
          {use.limitBytes !== null && (
            <div className="h-2 w-40 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("storage")}>
              <div className={cn("h-full rounded-full", use.level === "full" ? "bg-destructive" : use.level === "warn" ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
            </div>
          )}
          {use.trash > 0 && <span className="text-muted-foreground">{t("trash", { size: size(use.trash) })}</span>}
          {use.level === "full" && <span className="font-medium text-destructive">{t("full")}</span>}
          <Link href="/admin/files/trash" className="ms-auto flex items-center gap-1 text-sm underline" id="files-trash-link"><Trash2 className="size-4" />{t("trashLink", { n: inTrash })}</Link>
        </CardContent>
      </Card>

      {unused.count > 0 && (
        <Card id="files-unused">
          <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
            <span className="font-medium">{t("unusedCard.summary", { n: unused.count, size: size(unused.bytes) })}</span>
            <Link href={filesHref({ ...q, status: "unused", page: 1 })} className="underline">{t("unusedCard.see")}</Link>
            <span className="ms-auto"><UnusedButton count={unused.count} bytes={unused.bytes} oldCount={oldUnused.count} back={filesHref(q)} /></span>
          </CardContent>
        </Card>
      )}

      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground" id="files-nothing">{t("noKinds")}</p>
      ) : (
        <>
          <form action="/admin/files" className="flex flex-wrap items-end gap-2" id="files-filters">
            <div className="space-y-1">
              <label htmlFor="kind" className="block text-xs text-muted-foreground">{t("kind")}</label>
              <select id="kind" name="kind" defaultValue={q.kind ?? ""} className={selectClass}>
                <option value="">{t("allKinds")}</option>
                {visible.map((k) => {
                  const c = counts.get(k);
                  return <option key={k} value={k}>{t(`kinds.${k}`)}{c ? ` (${format.number(c.count)})` : ""}</option>;
                })}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="status" className="block text-xs text-muted-foreground">{t("status")}</label>
              <select id="status" name="status" defaultValue={q.status} className={selectClass}>
                {FILE_STATUSES.map((s) => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="size" className="block text-xs text-muted-foreground">{t("sizeFilter")}</label>
              <select id="size" name="size" defaultValue={q.size} className={selectClass}>
                {FILE_SIZES.map((s) => <option key={s} value={s}>{t(`sizes.${s}`)}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="sort" className="block text-xs text-muted-foreground">{t("sort")}</label>
              <select id="sort" name="sort" defaultValue={q.sort} className={selectClass}>
                {FILE_SORTS.map((s) => <option key={s} value={s}>{t(`sorts.${s}`)}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="q" className="block text-xs text-muted-foreground">{t("search")}</label>
              <Input id="q" name="q" defaultValue={q.q} className="w-56" maxLength={100} placeholder={t("searchHint")} />
            </div>
            <Button type="submit" variant="outline"><Filter className="size-4" />{t("show")}</Button>
            {filtered && <Link href="/admin/files" className="text-sm underline" id="files-clear">{t("clear")}</Link>}
          </form>

          <p className="text-sm tabular-nums text-muted-foreground" id="files-count">
            {list.total === 0 ? t("none") : t("summary", { total: list.total, from, to: from + list.files.length - 1 })}
          </p>

          {list.files.length > 0 && (
            <BulkFiles
              key={list.files.map((f) => f.id).join("-")}
              mode="files"
              back={filesHref(q)}
              items={list.files.map((f) => ({ key: f.key, name: f.name, uses: f.uses.map((u) => ({ place: u.place, text: placeText(u) })), shrink: f.contentType.startsWith("image/") && mayShrink(f.kind, f.key) }))}
            >
            <div className="overflow-x-auto rounded-md border">
              <Table id="files-table">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8"><AllCheck /></TableHead>
                    <TableHead className="w-16">{t("preview")}</TableHead>
                    <TableHead>{t("file")}</TableHead>
                    <TableHead>{t("usedIn")}</TableHead>
                    <TableHead className="text-right">{t("size")}</TableHead>
                    <TableHead>{t("uploaded")}</TableHead>
                    <TableHead className="w-28"><span className="sr-only">{t("actions")}</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.files.map((f) => {
                    const url = isPublicKind(f.kind) ? `/api/files/${f.key}` : signedFileUrl(f.key);
                    const image = f.contentType.startsWith("image/");
                    return (
                      <TableRow key={f.id} className="align-top" data-kind={f.kind} data-used={f.uses.length > 0 ? "1" : "0"}>
                        <TableCell className="pt-4"><RowCheck fileKey={f.key} name={f.name} /></TableCell>
                        <TableCell>
                          {url ? (
                            <a href={url} target="_blank" rel="noopener noreferrer" className="block size-12 overflow-hidden rounded border bg-muted" title={t("open")}>
                              {image ? (
                                // eslint-disable-next-line @next/next/no-img-element -- a signed, short-lived address; next/image would cache it
                                <img src={url} alt={f.name} loading="lazy" className="size-full object-cover" />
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
                        </TableCell>
                        <TableCell className="min-w-48 text-sm">
                          {f.uses.length === 0 ? (
                            <Badge variant="outline" className="text-amber-700 dark:text-amber-400">{t("unused")}</Badge>
                          ) : (
                            <ul className="space-y-0.5">
                              {f.uses.map((u, i) => {
                                const text = u.label ? `${t(`places.${u.place}`)}: ${u.label}` : t(`places.${u.place}`);
                                return <li key={i}>{u.href ? <Link href={u.href} className="hover:underline">{text}</Link> : text}</li>;
                              })}
                            </ul>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">{size(f.bytes)}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {when(f.createdAt)}
                          <div className="text-muted-foreground">{f.uploader ?? t("unknownUploader")}</div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          {mayReplace(f.kind) && <ReplaceButton fileKey={f.key} name={f.name} uses={f.uses.map(placeText)} preview={image ? url : null} />}
                          {image && mayShrink(f.kind, f.key) && <ShrinkButton keys={[f.key]} back={filesHref(q)} />}
                          <TrashFileButton
                            fileKey={f.key}
                            back={filesHref(q)}
                            name={f.name}
                            uses={f.uses.map((u) => ({ place: u.place, text: placeText(u) }))}
                          />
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
            <div className="flex items-center gap-2 text-sm" id="files-pages">
              {list.page > 1 && <Link href={filesHref(q, { page: list.page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft className="size-4" />{t("prev")}</Link>}
              <span className="tabular-nums">{t("page", { page: list.page, pages: list.pages })}</span>
              {list.page < list.pages && <Link href={filesHref(q, { page: list.page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("next")}<ChevronRight className="size-4" /></Link>}
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("note")} {t("trashNote", { days: 30 })}</p>
        </>
      )}
    </div>
  );
}
