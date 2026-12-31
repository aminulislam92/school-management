"use client";

// A school on its own domain (T19.7): Search Console's "HTML tag" code, put on the home page so
// Google can see the domain is the school's. Shown only when the school has its own domain.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveGoogleVerificationAction, type GoogleVerificationState } from "@/server/school/website-actions";

export function GoogleVerificationForm({ code, domain, account }: { code: string; domain: string; account: string | null }) {
  const t = useTranslations("websiteSettings.googleVerification");
  const [state, action, pending] = useActionState<GoogleVerificationState, FormData>(saveGoogleVerificationAction, {});
  return (
    <Card id="google-verification">
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <CardDescription>{t("hint", { domain })}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="gv-code">{t("label")}</Label>
            <Input key={`gv:${state.at ?? 0}`} id="gv-code" name="code" defaultValue={state.value ?? code} placeholder='<meta name="google-site-verification" content="…" />' autoComplete="off" spellCheck={false} aria-invalid={!!state.error} />
            <p className="text-xs text-muted-foreground">{t("help")}</p>
            {account && <p className="text-xs text-muted-foreground" id="gv-account">{t("addAccount", { account })}</p>}
          </div>
          {state.error && <p role="alert" className="text-sm text-destructive">{t("error")}</p>}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
            {state.saved && <span className="text-sm text-emerald-700" role="status">{t(state.value ? "saved" : "removed")}</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
