// /admin/view-only — where a refused save lands while the school's subscription is SUSPENDED
// (US-0.3, T6.2): what view-only means, what still works, and whom to call. Once the school
// is renewed the same page says everything works again.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { CheckCircle2, Lock } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/dal";
import { isStaff } from "@/server/auth/permissions";
import { schoolSubscription } from "@/server/school/subscription-access";

export default function ViewOnlyPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full max-w-2xl" />}>
      <ViewOnly />
    </Suspense>
  );
}

async function ViewOnly() {
  const user = await requireUser();
  const t = await getTranslations("viewOnly");
  const format = await getFormatter();
  await connection();
  const access = user.schoolId ? await schoolSubscription(user.schoolId) : null;
  const home = isStaff(user.roles) ? "/admin" : "/portal";

  if (!access?.readOnly) {
    return (
      <Card className="max-w-2xl" id="view-only-off">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><CheckCircle2 className="size-5 text-emerald-600" />{t("offTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p>{t("offText")}</p>
          <Link href={home} className={buttonVariants()}>{t("home")}</Link>
        </CardContent>
      </Card>
    );
  }

  const admin = user.roles.includes("ADMIN");
  const contact = admin ? ((await db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } }))?.alertPhone ?? null) : null;
  const day = (d: Date | null) => (d ? format.dateTime(d, { dateStyle: "long", timeZone: "Asia/Dhaka" }) : "—");
  return (
    <Card className="max-w-2xl border-destructive/40" id="view-only-on">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg text-destructive"><Lock className="size-5" />{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p>{t("notSaved")}</p>
        <p className="text-muted-foreground">{t("when", { end: day(access.endsAt), grace: day(access.graceEndsAt) })}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <h2 className="mb-1 font-medium">{t("worksTitle")}</h2>
            <ul className="list-disc space-y-0.5 pl-5">{(["see", "print", "export", "login"] as const).map((k) => <li key={k}>{t(`works.${k}`)}</li>)}</ul>
          </div>
          <div>
            <h2 className="mb-1 font-medium">{t("stoppedTitle")}</h2>
            <ul className="list-disc space-y-0.5 pl-5">{(["entry", "fees", "sms", "settings"] as const).map((k) => <li key={k}>{t(`stopped.${k}`)}</li>)}</ul>
          </div>
        </div>
        <p className="font-medium">{admin ? (contact ? t("callAdmin", { phone: contact }) : t("callUs")) : t("tellAdmin")}</p>
        <p className="text-muted-foreground">{t("safe")}</p>
        <Link href={home} className={buttonVariants({ variant: "outline" })}>{t("home")}</Link>
      </CardContent>
    </Card>
  );
}
