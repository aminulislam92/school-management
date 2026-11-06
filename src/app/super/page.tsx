// /super — the super admin's dashboard (US-0.5, T6.4): schools and how their subscriptions
// stand, students, this month's income (subscriptions, SMS), whom to call about renewing,
// the biggest schools, and the gateway phones.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/server/auth/dal";
import { GROUPS, type Group } from "@/server/services/platform-summary";
import { platformDashboard } from "@/server/super/dashboard";
import { devicesOverview } from "@/server/super/sms-devices";

const GROUP_STYLE: Record<Group, string> = {
  paid: "border-emerald-600/40 text-emerald-700 dark:text-emerald-400",
  trial: "border-sky-500/40 text-sky-700 dark:text-sky-400",
  ending: "border-amber-500/50 text-amber-700 dark:text-amber-400",
  grace: "border-orange-500/60 text-orange-700 dark:text-orange-400",
  viewOnly: "border-destructive/60 text-destructive",
  none: "text-muted-foreground",
};

export default async function SuperHomePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
      <SuperHome />
    </Suspense>
  );
}

async function SuperHome() {
  const user = await requirePermission("super.manage");
  const t = await getTranslations("superHome");
  const th = await getTranslations("home");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  await connection();
  const now = new Date();
  const [d, phones] = await Promise.all([platformDashboard(now), devicesOverview(now)]);
  const n = (x: number) => format.number(x);
  const taka = (paisa: number) => format.number(paisa / 100, { style: "currency", currency: "BDT", maximumFractionDigits: 0 });
  const day = (x: Date | null) => (x ? format.dateTime(x, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) : "—");
  const monthName = (m: string) => format.dateTime(new Date(`${m}-15T00:00:00Z`), { month: "short", timeZone: "UTC" });
  const inc = d.income;
  const change = inc.lastMonth.paisa ? (inc.thisMonth.paisa - inc.lastMonth.paisa) / inc.lastMonth.paisa : null;
  const most = Math.max(1, ...inc.months.map((m) => m.paisa));
  const urgent = d.schools.groups.grace + d.schools.groups.viewOnly;

  const tiles = [
    { k: "schools", v: n(d.schools.open), sub: t("schoolsSub", { suspended: d.schools.suspended, closed: d.schools.closed }), href: "/super/schools" },
    { k: "students", v: n(d.students), sub: t("studentsSub") },
    {
      k: "income", v: taka(inc.thisMonth.paisa),
      sub: change === null ? t("incomeSubNone", { n: inc.thisMonth.payments }) : t("incomeSub", { n: inc.thisMonth.payments, change: format.number(change, { style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 0 }) }),
      href: "/super/subscriptions",
    },
    { k: "mrr", v: taka(inc.mrrPaisa), sub: t("mrrSub") },
    { k: "sms", v: taka(inc.smsProfitPaisa), sub: t("smsSub", { cash: taka(inc.smsCashPaisa) }), href: "/super/sms/report", bad: inc.smsProfitPaisa < 0 },
    { k: "lowCredits", v: n(d.lowCredits), sub: t("lowCreditsSub"), href: "/super/sms/report#low-credits", warn: d.lowCredits > 0 },
  ];

  return (
    <div className="max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold">{th("welcomeUser", { name: (bn && user.nameBn) || user.nameEn })}</h1>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" id="super-tiles">
        {tiles.map((x) => {
          const body = (
            <>
              <div className="text-xs text-muted-foreground">{t(`tiles.${x.k}`)}</div>
              <div className={cn("text-2xl font-semibold tabular-nums", x.bad && "text-destructive", x.warn && "text-amber-700 dark:text-amber-400")}>{x.v}</div>
              <div className="text-xs text-muted-foreground">{x.sub}</div>
            </>
          );
          return x.href ? (
            <Link key={x.k} href={x.href} data-tile={x.k} className="rounded-lg border p-3 hover:bg-muted/50">{body}</Link>
          ) : (
            <div key={x.k} data-tile={x.k} className="rounded-lg border p-3">{body}</div>
          );
        })}
      </div>

      <section aria-labelledby="groups-title" className="space-y-2">
        <h2 id="groups-title" className="text-sm font-medium text-muted-foreground">{t("groupsTitle")}</h2>
        <div className="flex flex-wrap gap-2" id="sub-groups">
          {GROUPS.map((g) => (
            <span key={g} data-group={g} className={cn("rounded-full border px-3 py-1 text-sm", GROUP_STYLE[g])}>
              {t(`groups.${g}`)} <b className="tabular-nums">{n(d.schools.groups[g])}</b>
            </span>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card id="watch">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {urgent > 0 && <AlertTriangle className="size-4 text-destructive" />}
              {t("watchTitle")}
            </CardTitle>
            <p className="text-sm text-muted-foreground">{t("watchHint")}</p>
          </CardHeader>
          <CardContent>
            {d.watch.length === 0 ? (
              <p className="text-sm text-muted-foreground" id="watch-empty">{t("watchNone")}</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("school")}</TableHead>
                      <TableHead>{t("state")}</TableHead>
                      <TableHead>{t("until")}</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.watch.map((w) => (
                      <TableRow key={w.id} data-school={w.code} data-group={w.group}>
                        <TableCell className="whitespace-normal">
                          <Link href={`/super/schools/${w.id}`} className="font-medium underline-offset-4 hover:underline">{bn ? w.nameBn : w.nameEn}</Link>
                          <div className="text-xs text-muted-foreground">{[w.plan, w.phone].filter(Boolean).join(" · ")}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={GROUP_STYLE[w.group]}>{t(`groups.${w.group}`)}</Badge>
                          {w.group !== "none" && w.group !== "viewOnly" && w.daysLeft !== null && <div className="mt-1 text-xs text-muted-foreground">{t("daysLeft", { n: w.daysLeft })}</div>}
                        </TableCell>
                        <TableCell className="text-sm">{w.group === "grace" || w.group === "viewOnly" ? day(w.graceEndsAt ?? w.endsAt) : day(w.endsAt)}</TableCell>
                        <TableCell className="text-right">
                          <Link href={`/super/schools/${w.id}`} className={buttonVariants({ size: "sm", variant: w.group === "none" ? "outline" : "default" })}>
                            {t("renew")}
                            <ArrowRight className="size-4" />
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card id="income-months">
            <CardHeader>
              <CardTitle className="text-base">{t("incomeTitle")}</CardTitle>
              <p className="text-xs text-muted-foreground">{t("incomeHint")}</p>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5 text-sm">
                {inc.months.map((m) => (
                  <li key={m.month} className="grid grid-cols-[3.5rem_1fr_5.5rem] items-center gap-2" data-month={m.month}>
                    <span className="text-muted-foreground">{monthName(m.month)}</span>
                    <span className="h-2.5 rounded-full bg-muted" aria-hidden>
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((m.paisa / most) * 100)}%` }} />
                    </span>
                    <span className="text-right tabular-nums">{taka(m.paisa)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card id="big-schools">
            <CardHeader>
              <CardTitle className="text-base">{t("bigTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              {d.bigSchools.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("bigNone")}</p>
              ) : (
                <ol className="space-y-1 text-sm">
                  {d.bigSchools.map((s) => (
                    <li key={s.id} className="flex justify-between gap-2">
                      <Link href={`/super/schools/${s.id}`} className="truncate underline-offset-4 hover:underline">{bn ? s.nameBn : s.nameEn}</Link>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{t("studentsN", { n: s.students })}</span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          <Link href="/super/sms/devices" className="block rounded-lg border p-4 hover:bg-muted/50" id="sms-health">
            <div className="text-sm font-medium">{t("phonesTitle")}</div>
            <div className="text-sm text-muted-foreground">{t("phonesLine", { room: phones.roomToday, sent: phones.sentToday, phones: phones.devices.filter((x) => x.isActive).length })}</div>
            {(phones.offline > 0 || phones.resting > 0) && (
              <div className="mt-1 flex items-center gap-1 text-sm text-destructive">
                <AlertTriangle className="size-4" />
                {t("phonesProblems", { offline: phones.offline, resting: phones.resting })}
              </div>
            )}
          </Link>
        </div>
      </div>
    </div>
  );
}
