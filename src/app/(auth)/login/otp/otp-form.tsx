"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CodeCountdown, useClock, useSecondsLeft } from "@/components/code-countdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { otpAction, type OtpState } from "@/server/auth/otp-actions";

export function OtpForm() {
  const t = useTranslations("otpLogin");
  const [state, formAction, pending] = useActionState<OtpState, FormData>(otpAction, { step: "phone" });
  const error = state.error && (
    <p id="otp-error" role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`, { seconds: state.seconds ?? 0 })}</p>
  );

  if (state.step === "code") {
    return (
      <div className="space-y-4">
        <form action={formAction} className="space-y-4" noValidate>
          <input type="hidden" name="step" value="verify" />
          <input type="hidden" name="phone" value={state.phone} />
          <p className="text-sm text-muted-foreground" id="otp-sent">{t(state.resent ? "resent" : "sent", { phone: state.phone ?? "", minutes: state.code?.minutes ?? 0 })}</p>
          {state.code && <CodeCountdown key={state.code.at} seconds={state.code.expiresIn} id="otp-countdown" />}
          <div className="space-y-2">
            <Label htmlFor="code">{t("code")}</Label>
            <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" required autoFocus />
          </div>
          {error}
          <Button type="submit" className="w-full" disabled={pending} id="otp-verify">{pending ? t("checking") : t("signIn")}</Button>
        </form>
        <form action={formAction} className="flex items-center justify-between text-sm">
          <input type="hidden" name="step" value="resend" />
          <input type="hidden" name="phone" value={state.phone} />
          {state.code ? (
            <ResendButton key={state.code.at} seconds={state.code.resendIn} pending={pending} label={t("resend")} wait={(time) => t("resendIn", { time })} />
          ) : (
            <button type="submit" className="text-muted-foreground underline" disabled={pending} id="otp-resend">{t("resend")}</button>
          )}
          <Link href="/login/otp" className="text-muted-foreground underline">{t("otherNumber")}</Link>
        </form>
        <p className="text-xs text-muted-foreground">{t("notComing")}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="step" value="request" />
      <div className="space-y-2">
        <Label htmlFor="phone">{t("phone")}</Label>
        <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={state.phone} placeholder="01XXXXXXXXX" required aria-invalid={!!state.error} />
        <p className="text-xs text-muted-foreground">{t("phoneHint")}</p>
      </div>
      {error}
      <Button type="submit" className="w-full" disabled={pending} id="otp-send">{pending ? t("sending") : t("send")}</Button>
      <Link href="/login" className="block text-center text-sm text-muted-foreground underline">{t("withPassword")}</Link>
    </form>
  );
}

/** "Send again (0:45)": a new code may be asked for once a minute, so the button waits that long (T14.7). */
function ResendButton({ seconds, pending, label, wait }: { seconds: number; pending: boolean; label: string; wait: (time: string) => string }) {
  const left = useSecondsLeft(seconds);
  const clock = useClock();
  const waiting = left > 0;
  return (
    <button type="submit" className="text-muted-foreground underline disabled:no-underline disabled:opacity-70" disabled={pending || waiting} id="otp-resend">
      {waiting ? wait(clock(left)) : label}
    </button>
  );
}
