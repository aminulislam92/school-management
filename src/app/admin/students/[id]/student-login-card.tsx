// The student's portal login, on their profile (admins only): make one, reset the
// password, switch it off/on — or why it can't be made yet.
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSchoolDb } from "@/lib/tenant";
import { createStudentLoginAction } from "@/server/students/login-actions";
import { schoolLoginUrl, studentLoginState } from "@/server/students/login";
import { setUserActiveAction } from "@/server/users/users-actions";
import { RowActionButton } from "../../academic/_components/row-action-button";
import { ResetPasswordButton } from "../../users/reset-password-button";
import { CreateLogins } from "../_components/create-logins";

export async function StudentLoginCard({ studentId }: { studentId: number }) {
  const { school, sdb } = await getSchoolDb();
  const state = await studentLoginState(sdb, studentId);
  if (!state) return null;
  const t = await getTranslations("studentLogin");
  const tu = await getTranslations("usersPage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const u = state.user;
  const locked = u?.lockedUntil && u.lockedUntil > new Date();

  return (
    <Card id="student-login">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {t("title")}
          {u && (u.isActive ? <Badge variant="secondary">{t("on")}</Badge> : <Badge variant="destructive">{t("off")}</Badge>)}
          {locked && <Badge variant="outline" className="border-amber-500 text-amber-700">{tu("locked")}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {u && (
          <>
            <p id="login-info" className="text-muted-foreground">
              {t("loginWith")}: <span className="font-mono text-foreground">{u.username}</span>
              {" · "}
              {u.lastLoginAt ? t("lastLogin", { when: format.dateTime(u.lastLoginAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) }) : t("neverLoggedIn")}
              {u.mustChangePassword && u.isActive && <> · {t("mustChange")}</>}
            </p>
            {state.reason && state.reason !== "left" && u.isActive && <p className="text-xs text-amber-700 dark:text-amber-400">{t(`cantUseNow.${state.reason}`)}</p>}
            <div className="flex flex-wrap items-center gap-2">
              {u.isActive && <ResetPasswordButton userId={u.id} />}
              {u.isActive ? (
                <RowActionButton key="off" action={setUserActiveAction} fields={{ userId: u.id, active: "0" }} label={tu("deactivate")} confirmLabel={tu("deactivateConfirm")} errors="userErrors" variant="outline" />
              ) : (
                <RowActionButton key="on" action={setUserActiveAction} fields={{ userId: u.id, active: "1" }} label={tu("activate")} errors="userErrors" variant="outline" />
              )}
            </div>
          </>
        )}
        {!u && state.reason && (
          <p id="no-login-why" className="text-muted-foreground">
            {t(`why.${state.reason}`, { from: state.fromClass ? (bn ? state.fromClass.nameBn : state.fromClass.nameEn) : "" })}{" "}
            {(state.reason === "studentLoginOff" || state.reason === "belowClass") && (
              <Link href="/admin/settings/general" className="underline">
                {t("toSettings")}
              </Link>
            )}
          </p>
        )}
        {!u && !state.reason && <p className="text-muted-foreground">{t("noLoginYet")}</p>}
        {/* Always in the same place once it may be shown, so the new password survives the refresh after "create". */}
        {(u || !state.reason) && (
          <CreateLogins
            action={createStudentLoginAction.bind(null, studentId)}
            label={t("create")}
            school={bn ? school.nameBn : school.nameEn}
            loginUrl={await schoolLoginUrl()}
            nothingToDo={u ? true : undefined}
          />
        )}
      </CardContent>
    </Card>
  );
}
