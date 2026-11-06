// /admin/fees/reports — fee reports (ACCOUNTANT / ADMIN, US-6.8):
//   ?view=collection&from=&to=   money taken (one day = the daily report), by method / collector / day
//   ?view=dues&classId=&sectionId=  who still owes what
//   ?view=late&from=&to=         late fee collected and waived
// Every view prints (A4) and downloads as Excel with the same numbers (src/server/export/fees.ts).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { FileSpreadsheet, Filter } from "lucide-react";
import { cn } from "cn";
import { ExportLinks } from "@/components/export-links";
import { PrintButton } from "@/components/print-button";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, addMonths, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import type { SchoolDb } from "@/server/db/school-db";
import { REPORT_VIEWS, feeReportHref, parseFeeReportQuery, type FeeReportQuery } from "@/server/fees/report-query";
import { collectionReport, duesReport, lateFeeReport } from "@/server/fees/reports";
import { listSessions } from "@/server/students/list";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PRINT_CSS = `@media print {
  @page { size: A4 portrait; margin: 12mm; }
  body * { visibility: hidden !important; transition: none !important; }
  #report, #report * { visibility: visible !important; }
  #report { position: absolute; left: 0; top: 0; width: 100%; }
  #report table { font-size: 10px; }
  #report .overflow-x-auto { overflow: visible !important; }
}`;
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const EXPORT = { collection: "fee-collection", dues: "fee-dues", late: "fee-late" } as const;

export default async function FeeReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("feeReports");
  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Fmt = { money: (m: string) => string; day: (ymd: string) => string; name: (x: { nameBn: string; nameEn: string }) => string; number: (n: number) => string };

async function Reports({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("report.finance");
  await connection(); // "today"
  const t = await getTranslations("feeReports");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const today = toDhakaYmd(new Date());
  const q = parseFeeReportQuery(await searchParams, today);
  const { school, sdb } = await getSchoolDb();
  const fmt: Fmt = {
    money: (m) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`,
    day: (ymd) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }),
    name: (x) => (bn ? x.nameBn : x.nameEn),
    number: (n) => format.number(n),
  };
  const range = q.from === q.to ? fmt.day(q.from) : `${fmt.day(q.from)} – ${fmt.day(q.to)}`;

  return (
    <div className="max-w-6xl space-y-4">
      <style>{PRINT_CSS}</style>
      <nav aria-label={t("views.label")} className="flex gap-1 rounded-lg border p-0.5 print:hidden w-fit">
        {REPORT_VIEWS.map((v) => (
          <Link key={v} href={feeReportHref(q, { view: v })} aria-current={v === q.view ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", v === q.view ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {t(`views.${v}`)}
          </Link>
        ))}
      </nav>

      <div className="flex flex-wrap items-end gap-2 print:hidden">
        {q.view === "dues" ? <DuesFilter sdb={sdb} q={q} fmt={fmt} /> : <RangeFilter q={q} today={today} />}
        <div className="ml-auto flex gap-2">
          <PrintButton label={t("print")} />
          <a id="excel" href={feeReportHref(q, {}, `/api/export/${EXPORT[q.view]}`)} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <FileSpreadsheet className="size-4" />
            {t("excel.button")}
          </a>
          <ExportLinks report={EXPORT[q.view]} query={feeReportHref(q, {}, "").split("?")[1] ?? ""} idPrefix="report" excel={false} />
        </div>
      </div>

      <div id="report" className="space-y-4">
        <div>
          <p className="text-sm text-muted-foreground">{fmt.name(school)}</p>
          <h2 className="text-lg font-semibold">
            {t(`views.${q.view}`)}
            {q.view !== "dues" && <span className="ml-2 font-normal text-muted-foreground">{range}</span>}
          </h2>
        </div>
        {q.view === "collection" && <Collection sdb={sdb} q={q} fmt={fmt} />}
        {q.view === "dues" && <Dues sdb={sdb} q={q} fmt={fmt} />}
        {q.view === "late" && <Late sdb={sdb} q={q} fmt={fmt} />}
      </div>
    </div>
  );
}

async function RangeFilter({ q, today }: { q: FeeReportQuery; today: string }) {
  const t = await getTranslations("feeReports");
  const month = today.slice(0, 8) + "01";
  const lastMonth = addMonths(month, -1);
  const quick = [
    ["today", today, today],
    ["yesterday", addDays(today, -1), addDays(today, -1)],
    ["thisMonth", month, today],
    ["lastMonth", lastMonth, addDays(month, -1)],
  ] as const;
  return (
    <>
      <form action="/admin/fees/reports" className="flex flex-wrap items-end gap-2" id="range-form">
        <input type="hidden" name="view" value={q.view} />
        <div className="space-y-1">
          <label htmlFor="r-from" className="block text-xs text-muted-foreground">{t("from")}</label>
          <Input key={q.from} id="r-from" type="date" name="from" defaultValue={q.from} max={today} className="w-40" />
        </div>
        <div className="space-y-1">
          <label htmlFor="r-to" className="block text-xs text-muted-foreground">{t("to")}</label>
          <Input key={q.to} id="r-to" type="date" name="to" defaultValue={q.to} max={today} className="w-40" />
        </div>
        <Button type="submit" variant="outline">
          <Filter className="size-4" />
          {t("show")}
        </Button>
      </form>
      <div className="flex flex-wrap gap-1 pb-0.5">
        {quick.map(([k, from, to]) => (
          <Link key={k} href={feeReportHref(q, { from, to })} aria-current={q.from === from && q.to === to ? "true" : undefined} className={cn("rounded-md border px-2 py-1 text-xs", q.from === from && q.to === to ? "border-primary text-primary" : "text-muted-foreground hover:text-foreground")}>
            {t(`quick.${k}`)}
          </Link>
        ))}
      </div>
    </>
  );
}

async function DuesFilter({ sdb, q, fmt }: { sdb: SchoolDb; q: FeeReportQuery; fmt: Fmt }) {
  const t = await getTranslations("feeReports");
  const { sessions } = await listSessions(sdb, q.sessionId);
  const sections = await sdb.section.findMany({
    orderBy: [{ class: { order: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, classId: true, class: { select: { id: true, nameBn: true, nameEn: true } } },
  });
  const classes = [...new Map(sections.map((s) => [s.class.id, s.class])).values()];
  return (
    <form action="/admin/fees/reports" className="flex flex-wrap items-end gap-2" id="dues-form">
      <input type="hidden" name="view" value="dues" />
      <div className="space-y-1">
        <label htmlFor="d-session" className="block text-xs text-muted-foreground">{t("session")}</label>
        <select key={q.sessionId ?? 0} id="d-session" name="sessionId" defaultValue={q.sessionId ?? ""} className={selectClass}>
          <option value="">{t("currentSession")}</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="d-class" className="block text-xs text-muted-foreground">{t("class")}</label>
        <select key={q.classId ?? 0} id="d-class" name="classId" defaultValue={q.classId ?? ""} className={selectClass}>
          <option value="">{t("allClasses")}</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {fmt.name(c)}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="d-section" className="block text-xs text-muted-foreground">{t("section")}</label>
        <select key={q.sectionId ?? 0} id="d-section" name="sectionId" defaultValue={q.sectionId ?? ""} className={selectClass}>
          <option value="">{t("allSections")}</option>
          {sections
            .filter((s) => !q.classId || s.classId === q.classId)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {fmt.name(s.class)} — {s.name}
              </option>
            ))}
        </select>
      </div>
      <Button type="submit" variant="outline">
        <Filter className="size-4" />
        {t("show")}
      </Button>
    </form>
  );
}

function Tiles({ items }: { items: { id: string; label: string; value: string; hint?: string; tone?: "muted" | "warn" }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
      {items.map((i) => (
        <div key={i.id} id={`tile-${i.id}`} className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{i.label}</p>
          <p className={cn("text-xl font-semibold tabular-nums", i.tone === "muted" && "text-muted-foreground", i.tone === "warn" && "text-amber-700 dark:text-amber-400")}>{i.value}</p>
          {i.hint && <p className="text-xs text-muted-foreground">{i.hint}</p>}
        </div>
      ))}
    </div>
  );
}

async function Collection({ sdb, q, fmt }: { sdb: SchoolDb; q: FeeReportQuery; fmt: Fmt }) {
  const t = await getTranslations("feeReports");
  const tm = await getTranslations("receipt.methods");
  const r = await collectionReport(sdb, q);
  return (
    <>
      <Tiles
        items={[
          { id: "total", label: t("tiles.collected"), value: fmt.money(r.total), hint: t("tiles.receipts", { n: r.count }) },
          { id: "fee", label: t("tiles.feePart"), value: fmt.money(r.fee) },
          { id: "late", label: t("tiles.latePart"), value: fmt.money(r.late) },
          { id: "void", label: t("tiles.void"), value: fmt.money(r.voidTotal), hint: t("tiles.receipts", { n: r.voidCount }), tone: "muted" },
        ]}
      />
      {r.count === 0 ? (
        <p id="nothing" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noCollection")}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <SmallTable id="by-method" title={t("byMethod")} heads={[t("cols.method"), t("cols.count"), t("cols.amount")]} rows={r.byMethod.map((m) => [tm(m.method), fmt.number(m.count), fmt.money(m.total)])} />
          <SmallTable
            id="by-collector"
            title={t("byCollector")}
            heads={[t("cols.collector"), t("cols.count"), t("cols.cash"), t("cols.other"), t("cols.amount")]}
            rows={r.byCollector.map((c) => [fmt.name(c.name), fmt.number(c.count), fmt.money(c.cash), fmt.money(c.other), fmt.money(c.total)])}
          />
          {r.byDay.length > 1 && <SmallTable id="by-day" title={t("byDay")} heads={[t("cols.date"), t("cols.count"), t("cols.amount")]} rows={r.byDay.map((d) => [fmt.day(d.day), fmt.number(d.count), fmt.money(d.total)])} />}
        </div>
      )}
      <p className="text-xs text-muted-foreground print:hidden">
        {t("receiptsHint")}{" "}
        <Link href={q.from === q.to ? `/admin/fees/payments?day=${q.from}` : "/admin/fees/payments"} className="underline">
          {t("receiptsLink")}
        </Link>
      </p>
    </>
  );
}

function SmallTable({ id, title, heads, rows }: { id: string; title: string; heads: string[]; rows: string[][] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="overflow-x-auto rounded-md border">
        <Table id={id}>
          <TableHeader>
            <TableRow>
              {heads.map((h, i) => (
                <TableHead key={h} className={i > 0 ? "text-right" : undefined}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, j) => (
              <TableRow key={j}>
                {r.map((c, i) => (
                  <TableCell key={i} className={i > 0 ? "text-right tabular-nums" : undefined}>{c}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

async function Dues({ sdb, q, fmt }: { sdb: SchoolDb; q: FeeReportQuery; fmt: Fmt }) {
  const t = await getTranslations("feeReports");
  const { viewingIds } = await listSessions(sdb, q.sessionId);
  const r = await duesReport(sdb, { sessionIds: viewingIds, classId: q.classId, sectionId: q.sectionId });
  return (
    <>
      <Tiles
        items={[
          { id: "due", label: t("tiles.due"), value: fmt.money(r.total), hint: t("tiles.students", { n: r.rows.length }), tone: "warn" },
          { id: "fee", label: t("tiles.feePart"), value: fmt.money(r.fee) },
          { id: "late", label: t("tiles.latePart"), value: fmt.money(r.late) },
        ]}
      />
      {r.rows.length === 0 ? (
        <p id="nothing" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noDues")}</p>
      ) : (
        <>
          {r.byClass.length > 1 && (
            <SmallTable id="by-class" title={t("byClass")} heads={[t("cols.class"), t("cols.students"), t("cols.due")]} rows={r.byClass.map((c) => [fmt.name(c.class), fmt.number(c.students), fmt.money(c.total)])} />
          )}
          <div className="overflow-x-auto rounded-md border">
            <Table id="dues-list">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("cols.student")}</TableHead>
                  <TableHead>{t("cols.class")}</TableHead>
                  <TableHead>{t("cols.months")}</TableHead>
                  <TableHead className="text-right">{t("cols.fee")}</TableHead>
                  <TableHead className="text-right">{t("cols.lateFee")}</TableHead>
                  <TableHead className="text-right">{t("cols.due")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.rows.map((s) => (
                  <TableRow key={s.enrollmentId} data-student={s.studentCode}>
                    <TableCell>
                      <Link href={`/admin/fees/collect?e=${s.enrollmentId}`} className="font-medium hover:underline">{fmt.name(s)}</Link>{" "}
                      <span className="font-mono text-xs text-muted-foreground">{s.studentCode}</span>
                      {s.left && <Badge variant="outline" className="ml-1">{t("left")}</Badge>}
                      {s.phone && <div className="text-xs text-muted-foreground">{s.phone}</div>}
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap">{fmt.name(s.class)} ({s.section}) · {t("roll", { roll: s.roll })}</TableCell>
                    <TableCell className="max-w-72 text-xs whitespace-normal">{s.months.join(", ")}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmt.money(s.fee)}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(s.late) > 0 ? fmt.money(s.late) : "—"}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{fmt.money(s.due)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="font-semibold">
                  <TableCell colSpan={3}>{t("total")}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt.money(r.fee)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt.money(r.late)}</TableCell>
                  <TableCell className="text-right tabular-nums" id="dues-total">{fmt.money(r.total)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground print:hidden">{t("smsLater")}</p>
        </>
      )}
    </>
  );
}

async function Late({ sdb, q, fmt }: { sdb: SchoolDb; q: FeeReportQuery; fmt: Fmt }) {
  const t = await getTranslations("feeReports");
  const format = await getFormatter();
  const r = await lateFeeReport(sdb, q);
  return (
    <>
      <Tiles
        items={[
          { id: "collected", label: t("tiles.lateCollected"), value: fmt.money(r.collected) },
          { id: "waived", label: t("tiles.lateWaived"), value: fmt.money(r.waived), hint: t("tiles.waivers", { n: r.waivers.length }) },
          { id: "owed", label: t("tiles.lateOwed"), value: fmt.money(r.owedNow), hint: t("tiles.now"), tone: "warn" },
        ]}
      />
      {r.waivers.length === 0 ? (
        <p id="nothing" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noWaivers")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="waivers">
            <TableHeader>
              <TableRow>
                <TableHead>{t("cols.date")}</TableHead>
                <TableHead>{t("cols.student")}</TableHead>
                <TableHead>{t("cols.invoice")}</TableHead>
                <TableHead>{t("cols.reason")}</TableHead>
                <TableHead>{t("cols.by")}</TableHead>
                <TableHead className="text-right">{t("cols.waived")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.waivers.map((w) => (
                <TableRow key={w.id}>
                  <TableCell className="text-sm whitespace-nowrap">{format.dateTime(w.at, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</TableCell>
                  <TableCell>
                    <span className="font-medium">{fmt.name(w.student)}</span> <span className="font-mono text-xs text-muted-foreground">{w.student.studentCode}</span>
                    <div className="text-xs text-muted-foreground">{fmt.name(w.student.class)} ({w.student.section}) · {t("roll", { roll: w.student.roll })}</div>
                  </TableCell>
                  <TableCell className="text-sm">{w.invoice}</TableCell>
                  <TableCell className="max-w-64 text-sm whitespace-normal">{w.reason}</TableCell>
                  <TableCell className="text-sm">{w.by ? fmt.name(w.by) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmt.money(w.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
