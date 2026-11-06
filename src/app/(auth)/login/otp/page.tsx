// /login/otp — guardians log in with a code sent to their mobile (US-1.2, T5.11). School sites only.
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentSchool, getTenantHost } from "@/lib/tenant";
import { getCurrentUser, homePathFor } from "@/server/auth/dal";
import { OtpForm } from "./otp-form";

export default function OtpLoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <Suspense fallback={<CardHeader className="h-20" />}>
          <Header />
        </Suspense>
        <CardContent className="space-y-4">
          <OtpForm />
          <div className="flex justify-center">
            <LocaleSwitcher />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

async function Header() {
  const user = await getCurrentUser();
  if (user) redirect(homePathFor(user.roles));
  if ((await getTenantHost()).kind === "root") notFound();
  const school = await getCurrentSchool();
  if (!school) notFound();
  const t = await getTranslations("otpLogin");
  return (
    <CardHeader>
      <CardTitle className="text-xl">{t("title")}</CardTitle>
      <CardDescription>{t("description", { school: school.nameBn })}</CardDescription>
    </CardHeader>
  );
}
