import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentSchool, getTenantHost } from "@/lib/tenant";
import { getCurrentUser, homePathFor } from "@/server/auth/dal";
import { fileUrl } from "@/server/storage";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { LoginForm } from "./login-form";
import { DemoLoginPicker } from "./demo-logins";
import { db } from "@/lib/db";
import { DEMO_PASSWORD, readDemoLogins } from "@/server/demo/demo-logins";

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <Suspense fallback={<CardHeader className="h-20" />}>
          <LoginHeader />
        </Suspense>
        <CardContent className="space-y-4">
          <LoginForm />
          <Suspense fallback={null}>
            <DemoLogins />
          </Suspense>
          <Suspense fallback={null}>
            <GuardianLink />
          </Suspense>
          <div className="flex justify-center">
            <LocaleSwitcher />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

async function LoginHeader() {
  // Already logged in on this site → go straight to the right home page.
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(user.roles));

  const t = await getTranslations();
  const tenant = await getTenantHost();

  if (tenant.kind === "root") {
    return (
      <CardHeader>
        <CardTitle className="text-xl">{t("app.name")}</CardTitle>
        <CardDescription>{t("auth.superAdminLogin")}</CardDescription>
      </CardHeader>
    );
  }

  const school = await getCurrentSchool();
  if (!school) notFound();
  const locale = await getLocale();

  const logo = fileUrl(school.logoUrl);
  return (
    <CardHeader>
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element -- our own small, already-resized file
        <img src={logo} alt="" className="mb-2 size-16 object-contain" />
      )}
      <CardTitle className="text-xl">{locale === "bn" ? school.nameBn : school.nameEn}</CardTitle>
      <CardDescription>{t("auth.schoolLogin")}</CardDescription>
      {school.status !== "ACTIVE" && (
        <p id="school-closed" role="status" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {t("auth.errors.schoolClosed")}
        </p>
      )}
    </CardHeader>
  );
}

/** A demo school only (T22.4): its shared logins and their one password. */
async function DemoLogins() {
  const school = await getCurrentSchool();
  if (!school?.isDemo) return null;
  const row = await db.school.findUnique({ where: { id: school.id }, select: { demoLogins: true } });
  const logins = readDemoLogins(row?.demoLogins);
  if (!logins.length) return null;
  return <DemoLoginPicker logins={logins} password={DEMO_PASSWORD} />;
}

/** School sites only: guardians log in with a code by SMS (T5.11). */
async function GuardianLink() {
  if ((await getTenantHost()).kind === "root") return null;
  const t = await getTranslations("otpLogin");
  return (
    <Link href="/login/otp" className={buttonVariants({ variant: "outline", className: "w-full" })} id="to-otp">
      {t("link")}
    </Link>
  );
}
