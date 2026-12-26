// /super/profile — the super admin's own profile (T6.14): name and mobile, the email (changed only
// after a code to the new address), password, log out other devices, the last 20 things done.
import { PasswordChangedNote } from "@/components/auth/password-changed-note";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { KeyRound } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { emailChangeAction, logoutOtherDevicesAction, saveSuperProfileAction } from "@/server/super/profile-actions";
import { superProfile } from "@/server/super/profile";
import { EmailChangeForm, LogoutOthersButton, ProfileForm } from "./profile-forms";

export default async function SuperProfilePage() {
  const t = await getTranslations("superProfile");
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={null}><PasswordChangedNote /></Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Profile />
      </Suspense>
    </div>
  );
}

async function Profile() {
  const user = await requirePermission("super.manage");
  await connection();
  const t = await getTranslations("superProfile");
  const format = await getFormatter();
  const p = await superProfile(user.id);
  if (!p) return null;
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("about.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ProfileForm action={saveSuperProfileAction} saved={{ displayName: p.displayName ?? "", phone: p.phone ?? "" }} />
        </CardContent>
      </Card>

      <Card id="email">
        <CardHeader>
          <CardTitle className="text-base">{t("email.title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("email.current", { email: p.email ?? "—" })}</p>
        </CardHeader>
        <CardContent>
          <EmailChangeForm action={emailChangeAction} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("security.title")}</CardTitle>
          {p.lastLoginAt && <p className="text-sm text-muted-foreground">{t("security.lastLogin", { at: when(p.lastLoginAt) })}</p>}
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Link href="/change-password" className={buttonVariants({ size: "sm", variant: "outline" })}>
            <KeyRound className="size-3.5" />
            {t("security.changePassword")}
          </Link>
          <LogoutOthersButton action={logoutOtherDevicesAction} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("recent.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          {p.recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("recent.none")}</p>
          ) : (
            <ul className="divide-y text-sm" id="recent-activity">
              {p.recent.map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    <span className="font-mono text-xs">{r.action}</span> · {r.entity}
                    {r.schoolId !== null && <span className="text-muted-foreground"> · {t("recent.school", { id: r.schoolId })}</span>}
                  </span>
                  <span className="text-muted-foreground">{when(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
