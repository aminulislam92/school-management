"use client";

// A new grant (T21.3): what it is for, from whom.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addGrantAction, type GrantFormState } from "@/server/finance/income-actions";

export function GrantForm() {
  const t = useTranslations("financeGrants");
  const [state, action, pending] = useActionState(addGrantAction, { at: 0 } as GrantFormState);
  const v = state.saved ? { title: "", giver: "", purpose: "" } : (state.values ?? { title: "", giver: "", purpose: "" });
  return (
    <form action={action} key={state.at} className="space-y-3" id="grant-form" noValidate>
      {state.saved && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      <div className="space-y-1">
        <Label htmlFor="g-title">{t("fields.title")}</Label>
        <Input id="g-title" name="title" maxLength={120} defaultValue={v.title} placeholder={t("ph.title")} aria-invalid={!!state.errors?.title} />
        {state.errors?.title && <p className="text-xs text-destructive" role="alert">{t("errors.title")}</p>}
      </div>
      <div className="space-y-1">
        <Label htmlFor="g-giver">{t("fields.giver")}</Label>
        <Input id="g-giver" name="giver" maxLength={120} defaultValue={v.giver} placeholder={t("ph.giver")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="g-purpose">{t("fields.purpose")}</Label>
        <Input id="g-purpose" name="purpose" maxLength={300} defaultValue={v.purpose} placeholder={t("ph.purpose")} />
      </div>
      <Button type="submit" disabled={pending}><Plus className="size-4" />{t("add")}</Button>
    </form>
  );
}
