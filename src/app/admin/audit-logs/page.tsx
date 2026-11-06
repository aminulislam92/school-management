// /admin/audit-logs — who changed what, when, and from what (ADMIN, US-10.2, T5.19).
// Read-only. Filters: kind of record, kind of change, person, date range, the record's id;
// the same filters download as Excel / PDF.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Filter } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { auditChoices, auditLog } from "@/server/audit-log/audit-log";
import { AUDIT_PAGE_SIZE, auditHref, changeRows, parseAuditParams } from "@/server/audit-log/audit-query";
import { requirePermission } from "@/server/auth/dal";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const selectClass = "h-8 max-w-48 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

// Records with their own page: the id in a line opens it.
const OPENS: Record<string, (id: string) => string> = {
  Student: (id) => `/admin/students/${id}`,
  Staff: (id) => `/admin/staff/${id}`,
  Guardian: (id) => `/admin/guardians/${id}`,
  Payment: (id) => `/admin/fees/payments/${id}`,
  Notice: (id) => `/admin/notices/${id}`,
  Exam: (id) => `/admin/exams/${id}`,
  ResultBatch: (id) => `/admin/results/${id}`,
};

export default async function AuditLogsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("auditLog");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-6xl" />}>
        <Log searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Log({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("audit.read");
  const { school, sdb } = await getSchoolDb();
  const t = await getTranslations("auditLog");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const q = parseAuditParams(await searchParams);
  const [log, choices] = await Promise.all([auditLog(sdb, school.id, q), auditChoices(sdb, school.id)]);
  const label = (group: "entities" | "actions", key: string) => (t.has(`${group}.${key}`) ? t(`${group}.${key}`) : key);
  const person = (by: { platform: boolean; nameBn: string; nameEn: string } | null) => (!by ? t("system") : by.platform ? t("platform") : (bn ? by.nameBn : by.nameEn) || t("unnamed"));
  const when = (d: Date) => format.dateTime(d, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const filtered = Boolean(q.entity || q.action || q.user || q.from || q.to || q.q);
  const from = (log.page - 1) * AUDIT_PAGE_SIZE + 1;

  return (
    <div className="max-w-6xl space-y-4">
      <form action="/admin/audit-logs" className="flex flex-wrap items-end gap-2" id="audit-filters">
        <div className="space-y-1">
          <label htmlFor="entity" className="block text-xs text-muted-foreground">{t("entity")}</label>
          <select id="entity" name="entity" defaultValue={q.entity ?? ""} className={selectClass}>
            <option value="">{t("all")}</option>
            {choices.entities.map((e) => <option key={e} value={e}>{label("entities", e)}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="action" className="block text-xs text-muted-foreground">{t("action")}</label>
          <select id="action" name="action" defaultValue={q.action ?? ""} className={selectClass}>
            <option value="">{t("all")}</option>
            {choices.actions.map((a) => <option key={a} value={a}>{label("actions", a)}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="user" className="block text-xs text-muted-foreground">{t("who")}</label>
          <select id="user" name="user" defaultValue={q.user ? String(q.user) : ""} className={selectClass}>
            <option value="">{t("everyone")}</option>
            {choices.users.map((u) => <option key={u.id} value={u.id}>{person(u.by)}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="from" className="block text-xs text-muted-foreground">{t("from")}</label>
          <Input type="date" id="from" name="from" defaultValue={q.from ?? ""} className="w-38" />
        </div>
        <div className="space-y-1">
          <label htmlFor="to" className="block text-xs text-muted-foreground">{t("to")}</label>
          <Input type="date" id="to" name="to" defaultValue={q.to ?? ""} className="w-38" />
        </div>
        <div className="space-y-1">
          <label htmlFor="q" className="block text-xs text-muted-foreground">{t("entityId")}</label>
          <Input id="q" name="q" defaultValue={q.q ?? ""} className="w-28" maxLength={40} />
        </div>
        <Button type="submit" variant="outline"><Filter className="size-4" />{t("show")}</Button>
        {filtered && <Link href="/admin/audit-logs" className="text-sm underline" id="audit-clear">{t("clear")}</Link>}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm tabular-nums text-muted-foreground" id="audit-count">
          {log.total === 0 ? t("none") : t("summary", { total: log.total, from, to: from + log.rows.length - 1 })}
        </p>
        {log.total > 0 && <ExportLinks report="audit-log" query={auditHref(q).split("?")[1] ?? ""} idPrefix="audit" />}
      </div>

      {log.rows.length > 0 && (
        <div className="overflow-x-auto rounded-md border">
          <Table id="audit-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("when")}</TableHead>
                <TableHead>{t("who")}</TableHead>
                <TableHead>{t("what")}</TableHead>
                <TableHead>{t("changes")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {log.rows.map((r) => {
                const changes = changeRows(r.before, r.after);
                const open = OPENS[r.entity] && /^\d+$/.test(r.entityId) ? OPENS[r.entity](r.entityId) : null;
                return (
                  <TableRow key={r.id} className="align-top" data-entity={r.entity} data-action={r.action}>
                    <TableCell className="whitespace-nowrap text-xs">{when(r.createdAt)}</TableCell>
                    <TableCell className="text-sm">
                      {person(r.by)}
                      {r.ip && <div className="font-mono text-xs text-muted-foreground">{r.ip}</div>}
                    </TableCell>
                    <TableCell className="min-w-36 text-sm">
                      <Badge variant="outline">{label("actions", r.action)}</Badge>
                      <div className="mt-1">
                        {label("entities", r.entity)}{" "}
                        {open ? <Link href={open} className="font-mono text-xs underline">#{r.entityId}</Link> : <span className="font-mono text-xs text-muted-foreground">#{r.entityId}</span>}
                      </div>
                    </TableCell>
                    <TableCell className="min-w-64 max-w-xl whitespace-normal text-xs">
                      {changes.length === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <ul className="space-y-0.5">
                          {changes.map((c) => (
                            <li key={c.field} className="break-words">
                              <span className="font-mono text-muted-foreground">{c.field}:</span>{" "}
                              {c.before !== null && <><del className="text-destructive/80">{c.before}</del>{" → "}</>}
                              <span className={c.before !== null ? "font-medium" : undefined}>{c.after ?? t("empty")}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {log.pages > 1 && (
        <div className="flex items-center gap-2 text-sm" id="audit-pages">
          {log.page > 1 && <Link href={auditHref(q, { page: log.page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft className="size-4" />{t("prev")}</Link>}
          <span className="tabular-nums">{t("page", { page: log.page, pages: log.pages })}</span>
          {log.page < log.pages && <Link href={auditHref(q, { page: log.page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("next")}<ChevronRight className="size-4" /></Link>}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("readOnly")}</p>
    </div>
  );
}
