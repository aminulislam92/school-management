// /admin/upgrade?feature=fees — a module the school's plan doesn't have (US-0.3, T6.6): what it
// gives, the current plan and its modules, the plans that have it (with price), whom to call.
// Every locked menu item, page and save of that module lands here.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { CheckCircle2, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { db } from "@/lib/db";
import { getSchoolDb } from "@/lib/tenant";
import { requireUser } from "@/server/auth/dal";
import { STAFF_ROLES } from "@/server/auth/permissions";
import { schoolFeatures } from "@/server/school/plan-access";
import { featureSet } from "@/server/services/plan-features";
import { currentSubscription } from "@/server/services/subscription-state";
import { PLAN_FEATURES, type PlanFeature } from "@/server/super/plan-schema";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function UpgradePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full max-w-2xl" />}>
      <Upgrade searchParams={searchParams} />
    </Suspense>
  );
}

async function Upgrade({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser([...STAFF_ROLES]);
  const { school, sdb } = await getSchoolDb();
  await connection();
  const t = await getTranslations("upgrade");
  const tp = await getTranslations("plans");
  const format = await getFormatter();
  const raw = (await searchParams).feature;
  const asked = (PLAN_FEATURES as readonly string[]).includes(String(raw)) ? (String(raw) as PlanFeature) : null;
  const have = await schoolFeatures(school.id);
  const subs = await sdb.subscription.findMany({ where: { status: { not: "CANCELLED" } }, select: { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true, plan: { select: { name: true } } } });
  const planName = currentSubscription(subs, new Date()).current?.plan.name ?? null;
  // Plans the school could move to (plans are the platform's price list, not school data).
  const plans = asked ? (await db.plan.findMany({ where: { isActive: true }, orderBy: { price: "asc" }, select: { id: true, name: true, price: true, billingCycle: true, maxStudents: true, features: true } })).filter((p) => featureSet(p.features).has(asked)) : [];
  const admin = user.roles.includes("ADMIN");
  const contact = admin ? ((await db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } }))?.alertPhone ?? null) : null;

  if (asked && have.has(asked)) {
    return (
      <Card className="max-w-2xl" id="upgrade-have">
        <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><CheckCircle2 className="size-5 text-emerald-600" />{t("haveTitle", { module: tp(`features.${asked}`) })}</CardTitle></CardHeader>
        <CardContent><Link href="/admin" className={buttonVariants()}>{t("home")}</Link></CardContent>
      </Card>
    );
  }

  return (
    <div className="max-w-2xl space-y-4">
      <Card id="upgrade" data-feature={asked ?? ""}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Lock className="size-5" />{asked ? t("title", { module: tp(`features.${asked}`) }) : t("titleAny")}</CardTitle>
          {asked && <p className="text-sm text-muted-foreground">{t(`about.${asked}`)}</p>}
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div>
            <p className="font-medium">{planName ? t("yourPlan", { plan: planName }) : t("noPlan")}</p>
            <div className="mt-1 flex flex-wrap gap-1" id="have-modules">
              {PLAN_FEATURES.map((f) => (
                <Badge key={f} variant={have.has(f) ? "secondary" : "outline"} className={have.has(f) ? "" : "text-muted-foreground line-through"}>{tp(`features.${f}`)}</Badge>
              ))}
            </div>
          </div>
          {plans.length > 0 && (
            <div>
              <p className="font-medium">{t("plansWith")}</p>
              <ul className="mt-1 divide-y rounded-md border" id="plans-with">
                {plans.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted-foreground">
                      {format.number(Number(p.price), { style: "currency", currency: "BDT", maximumFractionDigits: 0 })} / {tp(`per.${p.billingCycle}`)} · {t("upTo", { n: p.maxStudents })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="font-medium">{admin ? (contact ? t("callAdmin", { phone: contact }) : t("callUs")) : t("tellAdmin")}</p>
          <p className="text-muted-foreground">{t("dataSafe")}</p>
          <Link href="/admin" className={buttonVariants({ variant: "outline" })}>{t("home")}</Link>
        </CardContent>
      </Card>
    </div>
  );
}
