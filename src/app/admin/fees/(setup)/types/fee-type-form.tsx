"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NamedFormState } from "@/server/academic/class-actions";
import { FEE_FREQUENCIES } from "@/server/fees/fee-type-schema";

type Values = { nameBn: string; nameEn: string; frequency: string };

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:opacity-60";

/** New fee type, or edit one. `frequencyLocked`: the type is in use, so its frequency can't change. */
export function FeeTypeForm({
  action,
  initial,
  submitLabel,
  cancelHref,
  frequencyLocked = false,
}: {
  action: (prev: NamedFormState, formData: FormData) => Promise<NamedFormState>;
  initial: Values;
  submitLabel: string;
  cancelHref?: string;
  frequencyLocked?: boolean;
}) {
  const t = useTranslations("feeTypes");
  const te = useTranslations("academicErrors");
  const tf = useTranslations("academicForm");
  const [state, formAction, pending] = useActionState(action, {});
  const v = (state.values as Values | undefined) ?? initial;
  const err = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate id="fee-type-form">
      <div key={state.at ?? 0} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="ft-nameBn">{tf("nameBn")}</Label>
          <Input id="ft-nameBn" name="nameBn" defaultValue={v.nameBn} maxLength={50} placeholder={t("nameBnHint")} aria-invalid={!!err.nameBn} />
          {err.nameBn && <p className="text-sm text-destructive">{te("name")}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="ft-nameEn">{tf("nameEn")}</Label>
          <Input id="ft-nameEn" name="nameEn" defaultValue={v.nameEn} maxLength={50} placeholder={t("nameEnHint")} aria-invalid={!!err.nameEn} />
          {err.nameEn && <p className="text-sm text-destructive">{te(err.nameEn === "nameTaken" ? "nameTaken" : "name")}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="ft-frequency">{t("frequency")}</Label>
          {/* A disabled select isn't sent: send the value in a hidden field instead. */}
          {frequencyLocked && <input type="hidden" name="frequency" value={v.frequency} />}
          <select id="ft-frequency" name={frequencyLocked ? undefined : "frequency"} defaultValue={v.frequency} disabled={frequencyLocked} aria-invalid={!!err.frequency} className={selectClass}>
            {FEE_FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {t(`frequencies.${f}`)}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">{frequencyLocked ? t("frequencyLocked") : t(`frequencyHint`)}</p>
          {err.frequency && <p className="text-sm text-destructive">{te(`fees.${err.frequency}`)}</p>}
        </div>
      </div>
      {err.form && (
        <p role="alert" className="text-sm text-destructive">
          {te(`fees.${err.form}`)}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {tf("saved")}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? tf("saving") : submitLabel}
        </Button>
        {cancelHref && (
          <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>
            {tf("cancel")}
          </Link>
        )}
      </div>
    </form>
  );
}
