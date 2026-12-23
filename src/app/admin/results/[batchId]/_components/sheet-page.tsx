// The three result lists on screen (US-7.6, T4.11), with PDF and Excel of exactly the same rows:
//   /admin/results/[batchId]/tabulation            ট্যাবুলেশন শিট
//   /admin/results/[batchId]/merit                 মেধাতালিকা
//   /admin/results/[batchId]/merit?list=meritAll   সবার মেধাতালিকা (উত্তীর্ণ, তারপর অকৃতকার্য)
//   /admin/results/[batchId]/merit?list=failed     অকৃতকার্য তালিকা (মেধাক্রমে)
// ?section=12 narrows to one section. A class teacher sees only their own section.
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FileSpreadsheet, FileText } from "lucide-react";
import { cn } from "cn";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import type { SheetKind } from "@/server/results/sheets";
import { sheetData } from "@/server/results/sheets-data";

const HREF: Record<SheetKind, string> = { tabulation: "tabulation", merit: "merit", meritAll: "merit?list=meritAll", failed: "merit?list=failed" };
const linkClass = "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm hover:bg-muted";

export async function SheetPage({ batchId, kind, sectionId }: { batchId: number; kind: SheetKind; sectionId?: number }) {
  const user = await requirePermission("result.review");
  const t = await getTranslations("resultSheets");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const num = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  const gpa = (n: number) => format.number(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const { sdb } = await getSchoolDb();
  await connection();
  const data = Number.isInteger(batchId) ? await sheetData(sdb, user, batchId, sectionId, new Date()) : null;
  if (!data) notFound();
  const b = data.d.batch;
  const shown = data.d.shownSection;
  const page = (k: SheetKind, sid?: number | null) => {
    const base = `/admin/results/${b.id}/${HREF[k]}`;
    return sid ? `${base}${base.includes("?") ? "&" : "?"}section=${sid}` : base;
  };
  const files = `batch=${b.id}&list=${kind}${shown ? `&section=${shown}` : ""}`;
  const count = kind === "tabulation" ? data.tabulation.rows.length : data[kind].length;

  return (
    <div className="space-y-5">
      <Link href={`/admin/results/${b.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold" id="sheet-title">{t(`titles.${kind}`)}</h1>
        <p className="text-sm text-muted-foreground">
          {name(b.class)} · {b.kind === "FINAL" ? t("finalResult") : b.exam?.name} · {t("session")} {b.session.name} · {t("count", { n: count })}
        </p>
        {kind !== "tabulation" && <p className="mt-1 text-sm text-muted-foreground" id="sheet-rule">{t(`rules.${kind}`)}</p>}
        {data.draft && <p className="mt-1 text-sm text-amber-700 dark:text-amber-400" id="sheet-draft">{t("draftNote")}</p>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 rounded-lg border p-1 text-sm" aria-label={t("titles.tabulation")} id="sheet-tabs">
          {(["tabulation", "merit", "meritAll", "failed"] as const).map((k) => (
            <Link key={k} href={page(k, shown)} aria-current={k === kind ? "page" : undefined} className={cn("rounded-md px-3 py-1", k === kind ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
              {t(`tabs.${k}`)}
            </Link>
          ))}
        </nav>
        <div className="flex gap-2">
          <a href={`/api/pdf/result-sheet/${b.id}?list=${kind}${shown ? `&section=${shown}` : ""}`} target="_blank" rel="noopener" className={linkClass} id="sheet-pdf">
            <FileText className="size-4" />
            {t("pdf")}
          </a>
          <a href={`/api/export/result-sheet?${files}`} className={linkClass} id="sheet-excel">
            <FileSpreadsheet className="size-4" />
            {t("excel")}
          </a>
        </div>
      </div>

      {data.d.sections.length > 1 && (
        <nav className="flex flex-wrap gap-2 text-sm" aria-label={t("section")} id="sheet-sections">
          <Link href={page(kind)} className={cn("rounded-md border px-2.5 py-1", !shown && "bg-muted font-medium")}>{t("allSections")}</Link>
          {data.d.sections.map((s) => (
            <Link key={s.id} href={page(kind, s.id)} className={cn("rounded-md border px-2.5 py-1", shown === s.id && "bg-muted font-medium")}>{s.name}</Link>
          ))}
        </nav>
      )}

      {count === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="sheet-empty">{t(`none.${kind}`)}</p>
      ) : kind === "tabulation" ? (
        <div className="overflow-x-auto rounded-md border">
          <Table id="sheet-table" className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 bg-background">{t("roll")}</TableHead>
                <TableHead className="sticky left-10 min-w-40 bg-background">{t("student")}</TableHead>
                {data.tabulation.subjects.map((s) => (
                  <TableHead key={s.key} className="text-center">
                    {name(s)}
                    <div className="font-mono font-normal text-muted-foreground">{s.code}</div>
                    {s.extra && <div className="text-xs font-normal text-amber-700 dark:text-amber-400">{t("notCounted")}</div>}
                  </TableHead>
                ))}
                <TableHead className="text-right">{t("total")}</TableHead>
                <TableHead className="text-right">{t("gpa")}</TableHead>
                <TableHead>{t("result")}</TableHead>
                <TableHead className="text-right">{t("merit")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.tabulation.rows.map((r) => (
                <TableRow key={r.resultId} data-row={r.studentCode}>
                  <TableCell className="sticky left-0 bg-background tabular-nums">{shown ? "" : `${r.section}-`}{num(r.roll)}</TableCell>
                  <TableCell className="sticky left-10 bg-background">
                    <div className="font-medium">{name(r)}</div>
                    <div className="font-mono text-muted-foreground">{r.studentCode}</div>
                  </TableCell>
                  {r.cells.map((c, i) => (
                    <TableCell key={i} className={cn("text-center tabular-nums", c?.failed && "text-destructive")}>
                      {c === null ? "—" : (
                        <>
                          <div className="font-medium">{c.absent ? t("absent") : c.missing ? t("missing") : num(c.obtained)}</div>
                          <div>{c.letter}{c.fourth && ` (${t("fourth")})`}</div>
                        </>
                      )}
                    </TableCell>
                  ))}
                  <TableCell className="text-right tabular-nums">{num(r.total)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.graded ? gpa(r.gpa) : "—"} <span className="text-muted-foreground">{r.letter}</span></TableCell>
                  <TableCell className={r.passed ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>{r.passed ? t("passed") : t("failed")}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.merit ? num(r.merit) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : kind === "merit" || kind === "meritAll" ? (
        <div className="max-w-4xl overflow-x-auto rounded-md border">
          <Table id="sheet-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("merit")}</TableHead>
                <TableHead>{t("sectionMerit")}</TableHead>
                <TableHead>{t("student")}</TableHead>
                <TableHead>{t("section")}</TableHead>
                <TableHead className="text-right">{t("roll")}</TableHead>
                <TableHead className="text-right">{t("total")}</TableHead>
                <TableHead className="text-right">{t("gpa")}</TableHead>
                {kind === "meritAll" && <TableHead>{t("result")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data[kind].map((r) => (
                <TableRow key={r.resultId} data-row={r.studentCode}>
                  <TableCell className="font-semibold tabular-nums">{r.merit ? num(r.merit) : "—"}</TableCell>
                  <TableCell className="tabular-nums">{r.sectionMerit ? num(r.sectionMerit) : "—"}</TableCell>
                  <TableCell>
                    {name(r)} <span className="font-mono text-xs text-muted-foreground">{r.studentCode}</span>
                  </TableCell>
                  <TableCell>{r.section}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.roll)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.total)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.graded ? gpa(r.gpa) : "—"} <span className="text-muted-foreground">{r.letter}</span></TableCell>
                  {kind === "meritAll" && (
                    <TableCell className={r.passed ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                      {r.passed ? t("passed") : `${t("failed")} (${t("failedN", { n: r.failedCount })})`}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="max-w-4xl overflow-x-auto rounded-md border">
          <Table id="sheet-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("merit")}</TableHead>
                <TableHead>{t("sectionMerit")}</TableHead>
                <TableHead>{t("section")}</TableHead>
                <TableHead className="text-right">{t("roll")}</TableHead>
                <TableHead>{t("student")}</TableHead>
                <TableHead className="text-right">{t("total")}</TableHead>
                <TableHead>{t("failedIn")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.failed.map((r) => (
                <TableRow key={r.resultId} data-row={r.studentCode}>
                  <TableCell className="font-semibold tabular-nums">{r.merit ? num(r.merit) : "—"}</TableCell>
                  <TableCell className="tabular-nums">{r.sectionMerit ? num(r.sectionMerit) : "—"}</TableCell>
                  <TableCell>{r.section}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.roll)}</TableCell>
                  <TableCell>
                    {name(r)} <span className="font-mono text-xs text-muted-foreground">{r.studentCode}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.total)}</TableCell>
                  <TableCell className="whitespace-normal text-destructive">
                    {r.subjects.map((s) => `${name(s)}${s.absent ? ` (${t("absent")})` : s.missing ? ` (${t("missing")})` : ""}`).join(", ")}
                    <span className="text-muted-foreground"> · {t("failedN", { n: r.failedCount })}</span>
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
