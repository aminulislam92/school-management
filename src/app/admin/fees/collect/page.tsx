// /admin/fees/collect?q=2026-0007&e=123 — taking fees (ACCOUNTANT / ADMIN, US-6.6).
// Search a student (Student ID, guardian phone, roll or name); one match opens at once,
// several give a list. The panel shows everything owed on that year's invoices, oldest first.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { collectPaymentAction } from "@/server/fees/collect-actions";
import { waiveLateFeeAction } from "@/server/fees/corrections-actions";
import { collectPanel, searchToCollect, type CollectPanel } from "@/server/fees/collect";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { waivableLateFee } from "@/server/services/payments";
import { CollectForm } from "./collect-form";
import { WaiveForm } from "./waive-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function CollectPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("feeCollect");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
        <Link href="/admin/fees/online" className="text-sm text-primary hover:underline" id="online-fees-link">{t("onlineLink")}</Link>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Collect searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Collect({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("fee.collect");
  await connection(); // "today" for the date box and the late marks
  const t = await getTranslations("feeCollect");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 60);
  const picked = Number(one(sp.e));
  const { sdb } = await getSchoolDb();

  const search = q ? await searchToCollect(sdb, q) : { rows: [], more: false };
  const enrollmentId = Number.isInteger(picked) && picked > 0 ? picked : search.rows.length === 1 ? search.rows[0].id : null;
  const panel = enrollmentId ? await collectPanel(sdb, enrollmentId) : null;
  const href = (e: number) => `/admin/fees/collect?${new URLSearchParams({ ...(q ? { q } : {}), e: String(e) })}`;

  return (
    <div className="max-w-6xl space-y-6">
      <form role="search" action="/admin/fees/collect" className="flex max-w-xl gap-2" id="fee-search">
        <Input key={q} name="q" type="search" defaultValue={q} placeholder={t("searchHint")} aria-label={t("search")} autoFocus={!panel} />
        <Button type="submit" variant="outline">
          <Search className="size-4" />
          {t("search")}
        </Button>
      </form>

      {q && search.rows.length === 0 && (
        <p id="no-match" className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          {t("noMatch")}
        </p>
      )}

      {search.rows.length > 1 && (
        <div className="overflow-x-auto rounded-md border" id="matches">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("student")}</TableHead>
                <TableHead>{t("studentId")}</TableHead>
                <TableHead>{t("classSection")}</TableHead>
                <TableHead className="text-right">{t("totalDue")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {search.rows.map((r) => (
                <TableRow key={r.id} data-enrollment={r.id} aria-current={r.id === enrollmentId ? "true" : undefined} className={r.id === enrollmentId ? "bg-muted/60" : undefined}>
                  <TableCell>
                    <Link href={href(r.id)} className="font-medium hover:underline">
                      {name(r.student)}
                    </Link>
                    {r.student.status !== "ACTIVE" && (
                      <Badge variant="outline" className="ml-2">
                        {t(`studentStatus.${r.student.status}`)}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.student.studentCode}</TableCell>
                  <TableCell className="text-sm">
                    {t("classLine", { session: r.session.name, class: name(r.class), section: r.section.name, roll: r.roll })}
                  </TableCell>
                  <TableCell className={`text-right tabular-nums ${r.openCount ? "font-medium" : "text-muted-foreground"}`}>{r.openCount ? money(r.due) : t("noDues")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {search.more && <p className="border-t p-2 text-center text-xs text-muted-foreground">{t("more")}</p>}
        </div>
      )}

      {enrollmentId && !panel && (
        <p role="alert" className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">
          {t("notFound")}
        </p>
      )}
      {panel && <Panel panel={panel} name={name} money={money} href={href} canWaive={can(user.roles, "lateFee.waive")} />}
      {!q && !panel && <p className="text-sm text-muted-foreground">{t("start")}</p>}
    </div>
  );
}

async function Panel({
  panel, name, money, href, canWaive,
}: { panel: CollectPanel; name: (x: { nameBn: string; nameEn: string }) => string; money: (m: string) => string; href: (e: number) => string; canWaive: boolean }) {
  const t = await getTranslations("feeCollect");
  const tm = await getTranslations("feeCollect.methods");
  const format = await getFormatter();
  const today = toDhakaYmd(new Date());
  const { enrollment: e, guardian, invoices, due, others, payments, advance } = panel;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]" id="collect-panel" data-enrollment={e.id}>
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/students/${e.student.id}`} className="hover:underline" id="panel-name">
              {name(e.student)}
            </Link>
            <span className="font-mono text-sm font-normal text-muted-foreground">{e.student.studentCode}</span>
            {e.student.status !== "ACTIVE" && <Badge variant="destructive">{t(`studentStatus.${e.student.status}`)}</Badge>}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {t("classLine", { session: e.session.name, class: name(e.class), section: e.section.name, roll: e.roll })}
            {e.group ? ` · ${name(e.group)}` : ""}
            {guardian ? ` · ${guardian.guardian.name} (${guardian.guardian.phone})` : ""}
          </p>
          <p className="text-sm">
            {t("owes")} <span className="font-semibold tabular-nums" id="panel-due">{money(due)}</span>
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {others.length > 0 && (
            <ul className="space-y-1 rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm dark:bg-amber-950/30" id="other-years">
              {others.map((o) => (
                <li key={o.id}>
                  {t("otherYear", { session: o.session.name, class: name(o.class), due: money(o.due) })}{" "}
                  <Link href={href(o.id)} className="font-medium underline">
                    {t("openYear")}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {canWaive && (
            <WaiveForm
              action={waiveLateFeeAction}
              invoices={invoices.flatMap((i) => {
                const max = waivableLateFee(i.lines, i.paidAmount);
                const late = fromPaisa(i.lines.filter((l) => l.type === "LATE_FEE" || l.type === "LATE_FEE_WAIVER").reduce((s, l) => s + toPaisa(l.amount), 0));
                return toPaisa(max) > 0 ? [{ id: i.id, title: i.title, late, max }] : [];
              })}
            />
          )}
          <CollectForm
            action={collectPaymentAction.bind(null, e.id)}
            invoices={invoices.map((i) => ({ id: i.id, title: i.title, dueDate: i.dueDate, lateDue: i.lateDue, feeDue: i.feeDue, due: i.due, upcoming: i.upcoming }))}
            // months to come, billed only if ticked (negative ids: on screen only)
            advance={advance.flatMap((f) => f.months).map((m, n) => ({ id: -(n + 1), advanceKey: m.key, title: m.invoice.title, dueDate: m.invoice.dueDate, lateDue: "0.00", feeDue: m.invoice.total, due: m.invoice.total, upcoming: true }))}
            today={today}
          />
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">{t("recent")}</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noPayments")}</p>
          ) : (
            <ul className="space-y-2 text-sm" id="recent-payments">
              {payments.map((p) => (
                <li key={p.id} className={p.status === "VOID" ? "text-muted-foreground line-through" : undefined}>
                  <div className="flex justify-between gap-2">
                    <Link href={`/admin/fees/payments/${p.id}`} className="font-mono text-xs hover:underline">
                      {p.receiptNo}
                    </Link>
                    <span className="font-medium tabular-nums">{money(p.amount)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {format.dateTime(p.paidAt, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" })} · {tm(p.method)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
