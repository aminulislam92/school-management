// /admin/library/reports — the library's reports (T16.7): books out, late, most read, lost books;
// members' cards (with / without / expired; a class, a section, all students or staff), lost and
// replaced cards; what is still owed (only for those who see money). Each as Excel or PDF with
// the same filters (/api/export/library). library.manage.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { FileSpreadsheet, FileText } from "lucide-react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { libraryReportTable, seesLibraryMoney } from "@/server/export/library";
import type { XlsxCell } from "@/server/export/xlsx";
import { CARD_FILTERS, LIBRARY_REPORTS, libraryReportQuery, parseLibraryReport, scopeParam } from "@/server/services/library-report";

/** Rows the page shows (the file has them all). */
const PAGE_ROWS = 300;
type Search = Promise<Record<string, string | string[] | undefined>>;

export default function LibraryReportsPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

async function Reports({ searchParams }: { searchParams: Search }) {
  const user = await requirePermission("library.manage");
  await connection(); // "today"
  const t = await getTranslations("libraryReports");
  const te = await getTranslations("exportFiles");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { school, sdb } = await getSchoolDb();
  const today = toDhakaYmd(new Date());
  const q = parseLibraryReport(await searchParams, today);
  const money = seesLibraryMoney(user.roles);
  const kinds = LIBRARY_REPORTS.filter((k) => k !== "dues" || money);
  const kind = kinds.includes(q.kind) ? q.kind : "out";
  const query = { ...q, kind };
  const table = await libraryReportTable(sdb, school, user.roles, query, today);
  const classes = kind === "cards" ? await sdb.schoolClass.findMany({ orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, sections: { orderBy: { name: "asc" }, select: { id: true, name: true } } } }) : [];
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const link = libraryReportQuery(query);
  const cell = (v: XlsxCell, kindOf: string | undefined) =>
    v === null || v === "" ? "" : v instanceof Date ? format.dateTime(v, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : typeof v === "number" && kindOf === "number" ? format.number(v, { maximumFractionDigits: 2 }) : String(v);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t("title")}>
        {kinds.map((k) => (
          <Link key={k} href={`/admin/library/reports?kind=${k}`} className={buttonVariants({ variant: k === kind ? "default" : "outline", size: "sm" })} aria-current={k === kind ? "page" : undefined} id={`report-${k}`}>
            {t(`kinds.${k}`)}
          </Link>
        ))}
      </nav>

      {(kind === "cards" || kind === "popular") && (
        <form method="get" className="flex flex-wrap items-end gap-3" id="report-filters">
          <input type="hidden" name="kind" value={kind} />
          {kind === "cards" ? (
            <>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">{t("scope")}</span>
                <select name="scope" defaultValue={scopeParam(query.scope)} className="block h-9 rounded-md border bg-transparent px-2">
                  <option value="all">{t("scopeAll")}</option>
                  {classes.map((c) => (
                    <optgroup key={c.id} label={name(c)}>
                      <option value={`class:${c.id}`}>{t("scopeClass", { cls: name(c) })}</option>
                      {c.sections.map((s) => <option key={s.id} value={`section:${s.id}`}>{`${name(c)} — ${s.name}`}</option>)}
                    </optgroup>
                  ))}
                  <option value="staff">{t("scopeStaff")}</option>
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">{t("cardFilter")}</span>
                <select name="cards" defaultValue={query.cards} className="block h-9 rounded-md border bg-transparent px-2">
                  {CARD_FILTERS.map((f) => <option key={f} value={f}>{t(`cardFilters.${f}`)}</option>)}
                </select>
              </label>
            </>
          ) : (
            <>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">{t("from")}</span>
                <Input type="date" name="from" defaultValue={query.from} max={today} className="w-40" />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">{t("to")}</span>
                <Input type="date" name="to" defaultValue={query.to} max={today} className="w-40" />
              </label>
            </>
          )}
          <Button type="submit" size="sm" variant="secondary">{t("show")}</Button>
        </form>
      )}

      {table && (
        <Card>
          <CardContent className="space-y-3 pt-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="text-sm text-muted-foreground">
                {table.subtitle?.slice(0, -1).map((line) => <p key={line}>{line}</p>)}
              </div>
              <div className="flex gap-2">
                <a href={`/api/export/library?${link}`} className={buttonVariants({ variant: "outline", size: "sm" })} id="library-excel" title={te("excelHint")}><FileSpreadsheet className="size-4" />Excel</a>
                <a href={`/api/export/library?${link}&format=pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })} id="library-pdf" title={te("pdfHint")}><FileText className="size-4" />PDF</a>
              </div>
            </div>
            {table.rows.length === 0 ? (
              <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="library-report-none">{t("none")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" id="library-report">
                  <thead>
                    <tr className="border-b text-left">
                      {table.columns.map((c) => <th key={c.header} className={cn("px-2 py-1.5 font-medium", c.kind === "number" && "text-right")}>{c.header}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.slice(0, PAGE_ROWS).map((r, i) => (
                      <tr key={i} className="border-b last:border-0">
                        {table.columns.map((c, j) => <td key={c.header} className={cn("px-2 py-1.5 align-top", c.kind === "number" && "text-right tabular-nums", c.kind === "text" && "font-mono text-xs")}>{cell(r[j] ?? null, c.kind)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {table.rows.length > PAGE_ROWS && <p className="pt-2 text-xs text-muted-foreground">{t("pageCut", { n: PAGE_ROWS, total: table.rows.length })}</p>}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
