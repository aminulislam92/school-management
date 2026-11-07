"use client";

// The office's buttons on an application (T6.10): one-click decisions, and the ones that need
// a reason (rejecting a TrxID or an application) or a note (cash received).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PayState } from "@/server/admission/pay-actions";

type Variant = "default" | "outline" | "ghost" | "destructive" | "secondary";

/** A decision with no question: verify a TrxID, accept, open again. */
export function DecideButton({ action, label, variant = "default", id }: { action: () => Promise<PayState>; label: string; variant?: Variant; id?: string }) {
  const t = useTranslations("onlineAdmission.decide");
  const [state, formAction, pending] = useActionState<PayState>(() => action(), {});
  return (
    <form action={formAction} className="inline-flex flex-col gap-1">
      <Button type="submit" size="sm" variant={variant} disabled={pending} id={id}>{label}</Button>
      {state.error && <span role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</span>}
    </form>
  );
}

/** A decision that needs words: the reason (shown to the parent) or a note. */
export function ReasonForm({ action, label, placeholder, required = true, sms = false, variant = "destructive", id }: {
  action: (prev: PayState, f: FormData) => Promise<PayState>; label: string; placeholder: string; required?: boolean; sms?: boolean; variant?: Variant; id?: string;
}) {
  const t = useTranslations("onlineAdmission.decide");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2" id={id}>
      <div key={state.at ?? 0} className="flex flex-wrap items-start gap-2">
        <Input name="reason" placeholder={placeholder} maxLength={300} className="min-w-0 flex-1 basis-56" aria-label={placeholder} aria-invalid={!!state.errors?.reason} />
        <Button type="submit" size="sm" variant={variant} disabled={pending} className="h-8">{label}</Button>
      </div>
      {sms && (
        <Label className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
          <input type="checkbox" name="sms" defaultChecked className="size-4 accent-primary" />{t("smsParent")}
        </Label>
      )}
      {state.errors?.reason && required && <p role="alert" className="text-xs text-destructive">{t("errors.reason")}</p>}
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
    </form>
  );
}
