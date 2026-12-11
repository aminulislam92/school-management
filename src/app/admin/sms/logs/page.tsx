// /admin/sms/logs — every SMS of the school (ADMIN, US-8.2, T5.10): to whom, what, when, and what
// happened (waiting, sent, delivered, failed, taken back), with the credit history beside it.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Filter } from "lucide-react";
import { cn } from "cn";
import { ExportLinks } from "@/components/export-links";
import { CreditUsage } from "@/components/sms/credit-usage";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { LOG_PURPOSES, LOG_STATUSES, logHref, parseLogParams } from "@/server/sms/log-query";
import { creditHistory, smsLog } from "@/server/sms/school-sms";
import { creditUsage } from "@/server/sms/usage";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const STATUS_STYLE: Record<string, string> = {
  QUEUED: "border-amber-500/50 text-amber-700 dark:text-amber-400", SENDING: "border-amber-500/50 text-amber-700 dark:text-amber-400",
  SENT: "border-sky-500/50 text-sky-700 dark:text-sky-400", DELIVERED: "border-emerald-600/50 text-emerald-700 dark:text-emerald-400",
  FAILED: "border-destructive/50 text-destructive", CANCELLED: "text-muted-foreground",
};

export default async function SmsLogsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("smsLogs");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-6xl" />}>
        <Logs searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Logs({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("sms.send");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("smsLogs");
  const ts = await getTranslations("smsStatus");
  const tp = await getTranslations("smsPurpose");
  const format = await getFormatter();
  const q = parseLogParams(await searchParams);
  await connection(); // the monthly use depends on today
  const tu = await getTranslations("creditUsage");
  const tdemo = await getTranslations("demoSchool");
  const [log, credits, usage] = await Promise.all([smsLog(sdb, q), creditHistory(sdb), creditUsage(sdb, new Date(), 6)]);
  // notes are written by the code ("ABSENT × 3", "refund: SMS #12 failed"); show them in words
  const noteText = (note: string | null) => {
    if (!note) return "";
    const use = /^([A-Z_]+) × (\d+)$/.exec(note);
    if (use && (LOG_PURPOSES as readonly string[]).includes(use[1])) return t("usageNote", { what: tp(use[1]), n: Number(use[2]) });
    const back = /^refund: SMS #\d+ (failed|cancelled)$/.exec(note);
    if (back) return t(`refund.${back[1]}`);
    return note;
  };
  const when = (d: Date) => format.dateTime(d, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });

  return (
    <div className="grid max-w-6xl gap-6 xl:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-4">
        <form action="/admin/sms/logs" className="flex flex-wrap items-end gap-2" id="log-filters">
          <div className="space-y-1">
            <label htmlFor="purpose" className="block text-xs text-muted-foreground">{t("purpose")}</label>
            <select id="purpose" name="purpose" defaultValue={q.purpose ?? ""} className={selectClass}>
              <option value="">{t("all")}</option>
              {LOG_PURPOSES.map((p) => <option key={p} value={p}>{tp(p)}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="status" className="block text-xs text-muted-foreground">{t("status")}</label>
            <select id="status" name="status" defaultValue={q.status ?? ""} className={selectClass}>
              <option value="">{t("all")}</option>
              {LOG_STATUSES.map((s) => <option key={s} value={s}>{ts(s)}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="month" className="block text-xs text-muted-foreground">{t("month")}</label>
            <Input type="month" id="month" name="month" defaultValue={q.month ?? ""} className="w-40" />
          </div>
          <div className="space-y-1">
            <label htmlFor="q" className="block text-xs text-muted-foreground">{t("phone")}</label>
            <Input id="q" name="q" inputMode="tel" defaultValue={q.phone ?? ""} placeholder="01711…" className="w-36" />
          </div>
          <Button type="submit" variant="outline"><Filter className="size-4" />{t("show")}</Button>
          {(q.purpose || q.status || q.month || q.phone) && <Link href="/admin/sms/logs" className="text-sm underline">{t("clear")}</Link>}
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm tabular-nums text-muted-foreground" id="log-counts">
            {t("counts", { total: log.total, ...log.counts, credits: log.credits })}
          </p>
          <ExportLinks report="sms-log" query={logHref(q, { page: 1 }).split("?")[1] ?? ""} idPrefix="log" />
        </div>

        {log.rows.length === 0 ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="log-empty">{t("none")}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table id="log-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("when")}</TableHead>
                  <TableHead>{t("to")}</TableHead>
                  <TableHead>{t("text")}</TableHead>
                  <TableHead className="text-right">{t("parts")}</TableHead>
                  <TableHead>{t("status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {log.rows.map((m) => (
                  <TableRow key={m.id} data-status={m.status} className="align-top">
                    <TableCell className="whitespace-nowrap text-xs">{when(m.createdAt)}<div className="text-muted-foreground">{tp(m.purpose)}</div></TableCell>
                    <TableCell className="font-mono text-xs">{m.to}</TableCell>
                    <TableCell className="min-w-56 max-w-sm">
                      <details>
                        <summary className="cursor-pointer list-none truncate text-sm">{m.body}</summary>
                        <p className="mt-1 whitespace-pre-wrap text-sm">{m.body}</p>
                      </details>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{format.number(m.parts)}</TableCell>
                    <TableCell className="min-w-40 text-xs">
                      <Badge variant="outline" className={cn(STATUS_STYLE[m.status])}>{ts(m.status)}</Badge>
                      <div className="mt-1 text-muted-foreground">
                        {m.status === "DELIVERED" && m.deliveredAt ? when(m.deliveredAt)
                          : m.sentAt ? when(m.sentAt)
                          : m.status === "QUEUED" && m.sendAfter ? t("after", { when: when(m.sendAfter) }) : null}
                      </div>
                      {(m.status === "FAILED" || m.status === "CANCELLED") && m.error && (m.error === "demo" ? <div className="max-w-48 text-amber-700 dark:text-amber-400">{tdemo("smsNotSent")}</div> : <div className="max-w-48 text-muted-foreground" title={m.error}>{m.error.slice(0, 80)}</div>)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {log.pages > 1 && (
          <div className="flex items-center gap-2 text-sm" id="log-pages">
            {q.page > 1 && <Link href={logHref(q, { page: q.page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft className="size-4" />{t("prev")}</Link>}
            <span className="tabular-nums">{t("page", { page: q.page, pages: log.pages })}</span>
            {q.page < log.pages && <Link href={logHref(q, { page: q.page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("next")}<ChevronRight className="size-4" /></Link>}
          </div>
        )}

        <section className="space-y-2" aria-labelledby="usage-title">
          <h2 id="usage-title" className="text-base font-semibold">{tu("title")}</h2>
          <p className="text-xs text-muted-foreground">{tu("hint")}</p>
          <CreditUsage usage={usage} />
        </section>
      </div>

      <Card className="h-fit" id="credit-history">
        <CardHeader>
          <CardTitle className="text-base">{t("creditsTitle")}</CardTitle>
          <p className="text-sm">{t("balance", { n: credits.balance })}</p>
        </CardHeader>
        <CardContent>
          {credits.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noCredits")}</p>
          ) : (
            <ul className="divide-y text-sm">
              {credits.rows.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-2 py-1.5" data-type={r.type}>
                  <span className="min-w-0">
                    <span className="block">{t(`types.${r.type}`)}{r.amount && Number(r.amount) > 0 ? ` · ${format.number(Number(r.amount), { style: "currency", currency: "BDT" })}` : ""}</span>
                    <span className="block text-xs text-muted-foreground">{format.dateTime(r.createdAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}{noteText(r.note) ? ` · ${noteText(r.note)}` : ""}</span>
                  </span>
                  <span className={cn("shrink-0 font-medium tabular-nums", r.credits > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
                    {r.credits > 0 ? "+" : ""}{format.number(r.credits)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
