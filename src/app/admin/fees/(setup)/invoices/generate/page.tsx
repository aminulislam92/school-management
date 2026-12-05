// /admin/fees/invoices/generate — make invoices by hand (US-6.4): admission or session fees,
// or monthly fees for a range of months (the job makes them every month by itself).
// Step 1: pick (GET form) → a preview of what would be made. Step 2: confirm.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { TRANSPORT_FEE_TYPE } from "@/server/services/transport-fee";
import { requirePermission } from "@/server/auth/dal";
import { sessionTypeOf } from "@/server/academic/teachers";
import { generateInvoicesAction } from "@/server/fees/fee-setup-actions";
import { previewInvoices, type InvoiceRequest } from "@/server/fees/invoices";
import { isYm } from "@/server/services/attendance";
import { ConfirmGenerate } from "./confirm-button";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function GenerateInvoicesPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("invoiceGenerate");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Generate searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Generate({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("fee.setup");
  await connection(); // "this month" depends on today
  const t = await getTranslations("invoiceGenerate");
  const tt = await getTranslations("feeTypes");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const today = toDhakaYmd(new Date());
  const thisMonth = today.slice(0, 7);
  const sp = await searchParams;
  const { sdb } = await getSchoolDb();

  const [sessions, feeTypes] = await Promise.all([
    sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } }),
    sdb.feeType.findMany({ where: { isActive: true, nameEn: { not: TRANSPORT_FEE_TYPE.nameEn } }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true, frequency: true } }), // T17.3: the transport fee has its own page
  ]);
  if (sessions.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSessions")}</p>;
  const session = sessions.find((s) => s.id === Number(one(sp.session))) ?? sessions[0];
  const classes = (await sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true } })).filter(
    (c) => sessionTypeOf(c.level) === session.type,
  );
  const picked = many(sp.class).map(Number);
  const classIds = picked.length ? classes.filter((c) => picked.includes(c.id)).map((c) => c.id) : classes.map((c) => c.id);
  const feeType = feeTypes.find((f) => f.id === Number(one(sp.fee)));
  const from = isYm(one(sp.from)) ? one(sp.from) : thisMonth;
  const to = isYm(one(sp.to)) ? one(sp.to) : thisMonth;
  const due = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.due)) ? one(sp.due) : today;

  const req: InvoiceRequest | null = feeType
    ? { sessionId: session.id, feeTypeId: feeType.id, classIds, period: feeType.frequency === "MONTHLY" ? { kind: "MONTHLY", from, to } : { kind: "ONE_TIME", dueDate: due } }
    : null;
  const preview = req ? await previewInvoices(sdb, req, today) : null;
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;

  return (
    <div className="grid max-w-6xl gap-6 lg:grid-cols-[22rem_1fr]">
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>{t("step1")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action="/admin/fees/invoices/generate" className="space-y-4" id="pick-form">
            <div className="space-y-2">
              <Label htmlFor="g-session">{t("session")}</Label>
              <select key={session.id} id="g-session" name="session" defaultValue={session.id} className={selectClass}>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.type === "COLLEGE" ? ` (${t("college")})` : ""}
                    {s.isCurrent ? ` — ${t("current")}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="g-fee">{t("feeType")}</Label>
              <select key={feeType?.id ?? 0} id="g-fee" name="fee" defaultValue={feeType?.id ?? ""} className={selectClass}>
                <option value="">{t("pickFee")}</option>
                {feeTypes.map((f) => (
                  <option key={f.id} value={f.id} disabled={f.frequency === "EXAM"}>
                    {name(f)} ({tt(`frequencies.${f.frequency}`)}){f.frequency === "EXAM" ? ` — ${t("examLaterShort")}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("classes")}</legend>
              <div className="grid grid-cols-2 gap-1">
                {classes.map((c) => (
                  <label key={`${session.id}:${c.id}`} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="class" value={c.id} defaultChecked={classIds.includes(c.id)} className="size-4 accent-primary" />
                    {name(c)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="space-y-2 rounded-md border p-3">
              <p className="text-xs font-medium text-muted-foreground">{t("forMonthly")}</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="g-from" className="text-xs">{t("from")}</Label>
                  <Input key={from} id="g-from" type="month" name="from" defaultValue={from} max={thisMonth} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="g-to" className="text-xs">{t("to")}</Label>
                  <Input key={to} id="g-to" type="month" name="to" defaultValue={to} max={thisMonth} />
                </div>
              </div>
              <p className="text-xs font-medium text-muted-foreground">{t("forOneTime")}</p>
              <div className="space-y-1">
                <Label htmlFor="g-due" className="text-xs">{t("dueDate")}</Label>
                <Input key={due} id="g-due" type="date" name="due" defaultValue={due} />
              </div>
            </div>
            <Button type="submit" variant="outline">
              <Calculator className="size-4" />
              {t("preview")}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="min-w-0 space-y-4">
        {!preview ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("pickFirst")}</p>
        ) : !preview.ok ? (
          <p id="preview-error" role="alert" className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">
            {t(`errors.${preview.error}`)}
          </p>
        ) : (
          <Card id="preview">
            <CardHeader>
              <CardTitle>
                {t("step2", { fee: bn ? preview.feeType.nameBn : preview.feeType.nameEn, session: preview.session })}
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {req!.period.kind === "MONTHLY" ? t("periodMonths", { from: req!.period.from, to: req!.period.to }) : t("periodOnce", { due: req!.period.dueDate })}
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("class")}</TableHead>
                      <TableHead className="text-right">{t("students")}</TableHead>
                      <TableHead className="text-right">{t("invoices")}</TableHead>
                      <TableHead className="text-right">{t("total")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.byClass.map((c) => (
                      <TableRow key={c.classId} data-class={c.classId} className={c.invoices ? undefined : "text-muted-foreground"}>
                        <TableCell>
                          {name(c)}
                          {c.noAmount > 0 && <span className="ml-2 text-xs text-amber-700 dark:text-amber-400">{t("noAmountShort", { n: c.noAmount })}</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{format.number(c.students)}</TableCell>
                        <TableCell className="text-right tabular-nums">{format.number(c.invoices)}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(c.total)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-medium">
                      <TableCell>{t("allTotal")}</TableCell>
                      <TableCell />
                      <TableCell className="text-right tabular-nums" id="preview-count">{format.number(preview.count)}</TableCell>
                      <TableCell className="text-right tabular-nums" id="preview-total">{money(preview.total)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {preview.already > 0 && <li id="already">{t("already", { n: preview.already })}</li>}
                {preview.noAmount > 0 && <li className="text-amber-700 dark:text-amber-400">{t("noAmount", { n: preview.noAmount })}</li>}
                <li>{t("discountNote")}</li>
              </ul>
              <ConfirmGenerate
                key={JSON.stringify(req)}
                action={generateInvoicesAction.bind(null, req!)}
                label={t("confirm", { n: preview.count })}
                nothing={preview.count === 0 ? t("nothing") : undefined}
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
