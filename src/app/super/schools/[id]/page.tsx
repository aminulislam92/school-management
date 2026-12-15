import { Fragment, Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, ExternalLink, Users } from "lucide-react";
import { CreditUsage } from "@/components/sms/credit-usage";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/server/auth/dal";
import { forSchool } from "@/server/db/school-db";
import { domainTarget } from "@/server/super/custom-domain";
import { schoolLevels } from "@/server/super/school-levels";
import { creditHistory } from "@/server/sms/school-sms";
import { creditUsage, LOW_CREDITS } from "@/server/sms/usage";
import { getSchoolDetail, listActivePlans } from "@/server/super/schools";
import { nextSubscriptionDefaults } from "@/server/super/subscriptions";
import { listPackages } from "@/server/super/sms-report";
import { sellCreditsAction, zeroSchoolCreditsAction } from "@/server/super/sms-report-actions";
import { zeroPreview } from "@/server/super/sms-zero";
import { SellCreditsForm } from "../../sms/report/money-forms";
import { ZeroSchoolForm } from "../../sms/zero-forms";
import { DomainForm } from "./domain-form";
import { LevelsForm } from "./levels-form";
import { PaymentForm } from "./payment-form";
import { SubscriptionForm } from "./subscription-form";
import { SchoolStatusBadge } from "../school-status-badge";
import { StatusForm } from "./status-form";
import { DemoForm } from "./demo-form";
import { DemoFillPanel } from "./demo-fill-panel";
import { lastDemoReset, lastDemoRuns } from "@/server/super/demo-fill";
import { fillDemoAction, resetDemoAction } from "@/server/super/demo-fill-actions";
import { DemoResetForm } from "./demo-reset-form";
import { DemoScheduleForm } from "./demo-schedule-form";
import { demoSchedule } from "@/server/demo/demo-schedule";
import { saveDemoScheduleAction, seenDemoAlertAction } from "@/server/super/demo-fill-actions";
import { DEMO_STEPS } from "@/server/demo/demo-steps";
import { demoBlockers } from "@/server/super/demo-school";
import { EnterSchoolButton } from "./enter-school-button";
import { recentImpersonations } from "@/server/super/impersonate";
import { startImpersonationAction } from "@/server/super/impersonate-actions";

type Params = Promise<{ id: string }>;

export default function SchoolDetailPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <SchoolDetail params={params} />
    </Suspense>
  );
}

async function SchoolDetail({ params }: { params: Params }) {
  await requirePermission("super.manage");
  const id = Number((await params).id);
  const school = Number.isInteger(id) && id > 0 ? await getSchoolDetail(id) : null;
  if (!school) notFound();

  await connection(); // this month's credit use depends on today
  const sdb = forSchool(school.id);
  const [t, ts, tp, tm, tu, td, tlv, tdemo, tz, plans, next, packages, usage, credits, levelRows, blockers, zero] = await Promise.all([
    getTranslations("schools"),
    getTranslations("subs"),
    getTranslations("plans"),
    getTranslations("smsMoney"),
    getTranslations("creditUsage"),
    getTranslations("customDomain"),
    getTranslations("schoolLevels"),
    getTranslations("demoSchool"),
    getTranslations("smsZero"),
    listActivePlans(),
    nextSubscriptionDefaults(school.id),
    listPackages(true),
    creditUsage(sdb, new Date(), 6),
    creditHistory(sdb, 10),
    schoolLevels(school.id),
    demoBlockers(school.id),
    zeroPreview(school.id),
  ]);
  const format = await getFormatter();
  const date = (d: Date) => format.dateTime(d, { dateStyle: "medium" });
  const taka = (n: number | string) => format.number(Number(n), { style: "currency", currency: "BDT" });
  const h = await headers();
  const host = (h.get("host") ?? "localhost:3000").replace(/^www\./, "");
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  const siteUrl = school.customDomain ? `https://${school.customDomain}` : `${proto}://${school.code}.${host}`;

  const info: [string, React.ReactNode][] = [
    [t("fields.nameEn"), school.nameEn],
    [t("fields.code"), <span key="c" className="font-mono">{school.code}</span>],
    [t("customDomain"), school.customDomain ?? "—"],
    [t("fields.eiin"), school.eiin ?? "—"],
    [t("fields.board"), school.board ? t(`boards.${school.board}`) : "—"],
    [t("fields.levels"), school.levels.map((l) => t(`levels.${l}`)).join(", ")],
    [t("fields.phone"), school.phone ?? "—"],
    [t("fields.email"), school.email ?? "—"],
    [t("address"), [school.upazila, school.district].filter(Boolean).join(", ") || "—"],
    [t("createdAt"), date(school.createdAt)],
  ];

  const stats: [string, number][] = [
    [t("students"), school._count.students],
    [t("staffCount"), school._count.staff],
    [t("classCount"), school._count.classes],
    [t("userCount"), school._count.users],
    [t("smsCredits"), school.setting?.smsCreditBalance ?? 0],
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/super/schools" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
          <ArrowLeft className="size-4" />
          {t("title")}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{school.nameBn}</h1>
          <SchoolStatusBadge status={school.status} label={t(`schoolStatus.${school.status}`)} />
          {school.isDemo && <Badge className="bg-amber-500 text-white hover:bg-amber-500" id="demo-badge">{tdemo("badge")}</Badge>}
          <Link href={`/super/schools/${school.id}/users`} className={buttonVariants({ variant: "outline", size: "sm" })} id="school-users">
            <Users className="size-4" />
            {t("usersLink")}
          </Link>
          <a href={`${siteUrl}/login`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ExternalLink className="size-4" />
            {t("openSite")}
          </a>
        </div>
      </div>

      <Suspense fallback={<Skeleton className="h-24 w-full" />}>
        <EnterSchool schoolId={school.id} />
      </Suspense>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map(([label, n]) => (
          <div key={label} className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{format.number(n)}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("sections.school")}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                {info.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("admins")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {school.admins.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                  <div>
                    <div className="font-medium">{a.staff?.nameBn ?? a.staff?.nameEn ?? "—"}</div>
                    <div className="font-mono text-xs text-muted-foreground">{a.email ?? a.phone}</div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {!a.isActive && <Badge variant="outline">{t("adminInactive")}</Badge>}
                    {a.mustChangePassword && <Badge variant="outline">{t("adminTempPassword")}</Badge>}
                    <Badge variant="secondary" className="font-normal">
                      {a.lastLoginAt ? t("lastLogin", { date: date(a.lastLoginAt) }) : t("neverLoggedIn")}
                    </Badge>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("subscriptionHistory")}</CardTitle>
            </CardHeader>
            <CardContent>
              {school.subscriptions.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noSubscriptions")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("fields.plan")}</TableHead>
                        <TableHead>{t("status")}</TableHead>
                        <TableHead>{t("period")}</TableHead>
                        <TableHead className="text-right">{t("paid")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {school.subscriptions.map((s) => (
                        <Fragment key={s.id}>
                          <TableRow className={s.status === "CANCELLED" ? "text-muted-foreground" : undefined}>
                            <TableCell>{s.plan.name}</TableCell>
                            <TableCell>{t(`subStatus.${s.status}`)}</TableCell>
                            <TableCell className="text-sm">
                              {date(s.startsAt)} – {date(s.endsAt)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{taka(s.paid.toString())}</TableCell>
                          </TableRow>
                          {s.payments.map((p) => (
                            <TableRow key={`p${p.id}`} className="border-0 text-xs text-muted-foreground">
                              <TableCell colSpan={3} className="py-1 pl-6">
                                {date(p.paidAt)} · {ts(`methods.${p.method}`)}
                                {p.trxId && <span className="font-mono"> · {p.trxId}</span>}
                                {p.note && <> · {p.note}</>}
                              </TableCell>
                              <TableCell className="py-1 text-right tabular-nums">{taka(p.amount.toString())}</TableCell>
                            </TableRow>
                          ))}
                        </Fragment>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ts("newSubscription")}</CardTitle>
            </CardHeader>
            <CardContent>
              <SubscriptionForm
                schoolId={school.id}
                startsOn={next.startsOn}
                planId={next.planId}
                plans={plans.map((p) => ({
                  id: p.id,
                  cycle: p.billingCycle,
                  label: `${p.name} — ${taka(p.price.toString())} / ${tp(`per.${p.billingCycle}`)}`,
                }))}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ts("payment")}</CardTitle>
            </CardHeader>
            <CardContent>
              <PaymentForm
                schoolId={school.id}
                today={next.today}
                subscriptions={school.subscriptions
                  .filter((s) => s.status !== "CANCELLED")
                  .map((s) => ({
                    id: s.id,
                    price: s.plan.price.toString(),
                    label: `${s.plan.name} · ${date(s.startsAt)} – ${date(s.endsAt)}`,
                  }))}
              />
            </CardContent>
          </Card>

          <Card id="credit-card">
            <CardHeader>
              <CardTitle>{tu("title")}</CardTitle>
              <p className="text-sm text-muted-foreground">
                {tu("balance", { n: credits.balance })}
                {credits.balance < LOW_CREDITS && <Badge variant="destructive" className="ml-2">{tu("low")}</Badge>}
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <CreditUsage usage={usage} />
              {credits.rows.length > 0 && (
                <div>
                  <h3 className="mb-1 text-sm font-medium">{tu("recent")}</h3>
                  <ul className="divide-y text-sm" id="credit-recent">
                    {credits.rows.map((r) => (
                      <li key={r.id} className="flex justify-between gap-2 py-1" data-type={r.type}>
                        <span>
                          {tu(`types.${r.type}`)}
                          <span className="text-muted-foreground"> · {date(r.createdAt)}{r.note ? ` · ${r.note}` : ""}</span>
                        </span>
                        <span className="tabular-nums">{r.credits > 0 ? "+" : ""}{format.number(r.credits)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card id="sell-card">
            <CardHeader>
              <CardTitle>{tm("sellTitle")}</CardTitle>
              <p className="text-sm text-muted-foreground">{tm("sellHint", { balance: school.setting?.smsCreditBalance ?? 0 })}</p>
            </CardHeader>
            <CardContent>
              <SellCreditsForm action={sellCreditsAction.bind(null, school.id)} packages={packages.map((p) => ({ id: p.id, name: p.name, credits: p.credits, pricePaisa: p.pricePaisa }))} />
            </CardContent>
          </Card>

          {!school.isDemo && (
            <Card id="zero-card">
              <CardHeader>
                <CardTitle>{tz("oneTitle")}</CardTitle>
                <p className="text-sm text-muted-foreground">{tz("oneHint")}</p>
              </CardHeader>
              <CardContent>
                <ZeroSchoolForm action={zeroSchoolCreditsAction.bind(null, school.id)} preview={zero} />
              </CardContent>
            </Card>
          )}

          <Card id="levels-card">
            <CardHeader>
              <CardTitle>{tlv("title")}</CardTitle>
              <p className="text-sm text-muted-foreground">{tlv("intro")}</p>
            </CardHeader>
            <CardContent>
              <LevelsForm schoolId={school.id} rows={levelRows} />
            </CardContent>
          </Card>

          <Card id="domain-card">
            <CardHeader>
              <CardTitle>{td("title")}</CardTitle>
              <p className="text-sm text-muted-foreground">{td("intro", { sub: `${school.code}.${host}` })}</p>
            </CardHeader>
            <CardContent>
              <DomainForm schoolId={school.id} current={school.customDomain} target={domainTarget()} />
            </CardContent>
          </Card>

          <Card id="demo-card">
            <CardHeader>
              <CardTitle>{tdemo("title")}</CardTitle>
              <p className="text-sm text-muted-foreground">{tdemo("intro")}</p>
            </CardHeader>
            <CardContent>
              <DemoForm id={school.id} code={school.code} isDemo={school.isDemo} blockers={blockers} />
            </CardContent>
          </Card>

          {school.isDemo && (
            <Suspense fallback={<Skeleton className="h-64 w-full" />}>
              <DemoScheduleCard schoolId={school.id} />
              <DemoFill schoolId={school.id} code={school.code} />
            </Suspense>
          )}

          <Card>
            <CardHeader>
              <CardTitle>{t("changeStatus")}</CardTitle>
            </CardHeader>
            <CardContent>
              <StatusForm id={school.id} current={school.status} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("history")}</CardTitle>
            </CardHeader>
            <CardContent>
              {school.history.length === 0 && <p className="text-sm text-muted-foreground">{t("noHistory")}</p>}
              <ol id="school-history" className="space-y-3 text-sm">
                {school.history.map((h) => {
                  const after = (h.after ?? {}) as { status?: string; reason?: string | null; isDemo?: boolean };
                  return (
                    <li key={h.id} className="border-l-2 pl-3">
                      <div className="font-medium">
                        {h.action === "STATUS" && after.status
                          ? t("historyStatus", { status: t(`schoolStatus.${after.status}`) })
                          : h.action === "DEMO"
                            ? tdemo(after.isDemo ? "historyOn" : "historyOff")
                            : h.action === "DEMO_RESET"
                              ? tdemo("historyReset")
                              : h.action === "DEMO_SCHEDULE"
                                ? tdemo("historySchedule")
                            : t(`historyAction.${h.action === "CREATE" ? "CREATE" : "OTHER"}`)}
                      </div>
                      {after.reason && <div className="text-muted-foreground">{after.reason}</div>}
                      <div className="text-xs text-muted-foreground">
                        {format.dateTime(h.createdAt, { dateStyle: "medium", timeStyle: "short" })}
                        {h.user?.email ? ` · ${h.user.email}` : ""}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

/** T22.6: the automatic reset — when, what, and how the last one went. */
async function DemoScheduleCard({ schoolId }: { schoolId: number }) {
  const t = await getTranslations("demoSchedule");
  const tf = await getTranslations("demoFill");
  const format = await getFormatter();
  const s = await demoSchedule(schoolId);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const unseen = s.lastOk === false && s.lastRunAt && (!s.alertSeenAt || s.alertSeenAt < s.lastRunAt);
  return (
    <Card id="demo-schedule">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-1 text-sm">
          <li>{s.runningSince ? t("running", { at: when(s.runningSince) }) : s.isOn && s.nextRunAt ? t("next", { at: when(s.nextRunAt) }) : t("off")}</li>
          {s.lastRunAt && <li className={s.lastOk ? "text-muted-foreground" : "text-destructive"}>{t(s.lastOk ? "lastOk" : "lastFailed", { at: when(s.lastRunAt) })}</li>}
          {s.lastNote && !s.lastOk && <li className="whitespace-pre-wrap text-xs text-destructive">{s.lastNote}</li>}
        </ul>
        {unseen && (
          <form action={seenDemoAlertAction.bind(null, schoolId)}>
            <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })} id="demo-alert-seen">{t("seen")}</button>
          </form>
        )}
        <DemoScheduleForm
          action={saveDemoScheduleAction.bind(null, schoolId)}
          saved={{ isOn: s.isOn, mode: s.mode, time: s.time, everyHours: s.everyHours, weekday: s.weekday, steps: s.steps }}
          steps={DEMO_STEPS.map((k) => ({ key: k, name: tf(`steps.${k}.name`) }))}
        />
      </CardContent>
    </Card>
  );
}

/** T22.3: fill a demo school, one demo at a time, with when each last ran. */
async function DemoFill({ schoolId, code }: { schoolId: number; code: string }) {
  const t = await getTranslations("demoFill");
  const tr = await getTranslations("demoReset");
  const format = await getFormatter();
  const [runs, reset] = await Promise.all([lastDemoRuns(schoolId), lastDemoReset(schoolId)]);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const lastReset = reset ? (reset.error ? tr("lastFailed", { at: when(reset.at), error: reset.error }) : tr("last", { at: when(reset.at), seconds: reset.seconds ?? 0, failed: reset.failed?.length ?? 0 })) : null;
  const line = (s: Record<string, unknown>) => Object.entries(s).map(([k, v]) => `${k}: ${String(v)}`).join(", ");
  const rows = DEMO_STEPS.map((step) => {
    const r = runs[step];
    return { step, last: r ? { at: format.dateTime(r.at, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }), summary: r.summary ? line(r.summary) : null, error: r.error } : null };
  });
  return (
    <Card id="demo-fill-card">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <DemoResetForm action={resetDemoAction.bind(null, schoolId)} code={code} last={lastReset} />
        <DemoFillPanel action={fillDemoAction.bind(null, schoolId)} rows={rows} />
      </CardContent>
    </Card>
  );
}

/** T6.17: enter the school as one of its admins, and the platform's own log of the visits. */
async function EnterSchool({ schoolId }: { schoolId: number }) {
  const t = await getTranslations("impersonation");
  const format = await getFormatter();
  const visits = await recentImpersonations(schoolId);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  return (
    <Card id="impersonation">
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <EnterSchoolButton action={startImpersonationAction} schoolId={schoolId} />
        {visits.length > 0 && (
          <ul className="divide-y text-sm" id="impersonation-log">
            {visits.map((v) => (
              <li key={v.id} className="py-1.5">
                {t("logLine", { by: v.by, as: v.as, from: when(v.startedAt), to: v.endedAt ? when(v.endedAt) : v.until ? when(v.until) : "—", ended: v.endedAt ? "yes" : "no" })}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
