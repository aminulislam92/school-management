"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LeaveTypeFormState } from "@/server/staff/leave-actions";

type Values = { nameBn: string; nameEn: string; daysPerYear: string; sortOrder: string; prorateFirstYear?: string };

/** New leave type, or edit one. An empty "days a year" = no limit. */
export function LeaveTypeForm({
  action,
  initial,
  submitLabel,
  cancelHref,
}: {
  action: (prev: LeaveTypeFormState, formData: FormData) => Promise<LeaveTypeFormState>;
  initial: Values;
  submitLabel: string;
  cancelHref?: string;
}) {
  const t = useTranslations("leave");
  const tf = useTranslations("academicForm");
  const [state, formAction, pending] = useActionState(action, {});
  const v = (state.values as Values | undefined) ?? initial;
  const err = state.errors ?? {};
  const fieldError = (k: string) => err[k] && <p className="text-sm text-destructive">{t(`errors.${err[k]}`)}</p>;

  return (
    <form action={formAction} className="space-y-4" noValidate id="leave-type-form">
      <div key={state.at ?? 0} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="lt-nameBn">{tf("nameBn")}</Label>
          <Input id="lt-nameBn" name="nameBn" defaultValue={v.nameBn} maxLength={60} placeholder={t("typeNameBnHint")} aria-invalid={!!err.nameBn} />
          {fieldError("nameBn")}
        </div>
        <div className="space-y-2">
          <Label htmlFor="lt-nameEn">{tf("nameEn")}</Label>
          <Input id="lt-nameEn" name="nameEn" defaultValue={v.nameEn} maxLength={60} placeholder={t("typeNameEnHint")} aria-invalid={!!err.nameEn} />
          {fieldError("nameEn")}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="lt-days">{t("daysPerYear")}</Label>
            <Input id="lt-days" name="daysPerYear" inputMode="numeric" defaultValue={v.daysPerYear} aria-invalid={!!err.daysPerYear} aria-describedby="lt-days-hint" />
            <p id="lt-days-hint" className="text-xs text-muted-foreground">{t("daysPerYearHint")}</p>
            {fieldError("daysPerYear")}
          </div>
          <div className="space-y-2">
            <Label htmlFor="lt-order">{t("sortOrder")}</Label>
            <Input id="lt-order" name="sortOrder" inputMode="numeric" defaultValue={v.sortOrder} aria-invalid={!!err.sortOrder} />
            {fieldError("sortOrder")}
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="prorateFirstYear" defaultChecked={v.prorateFirstYear === "on"} className="mt-0.5 size-4" />
          <span>
            {t("prorate")}
            <span className="block text-xs text-muted-foreground">{t("prorateHint")}</span>
          </span>
        </label>
      </div>
      {err.form && (
        <p role="alert" className="text-sm text-destructive">
          {t(`errors.${err.form}`)}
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
