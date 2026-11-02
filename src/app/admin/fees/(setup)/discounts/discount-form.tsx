"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { NamedFormState } from "@/server/academic/class-actions";
import { DISCOUNT_TYPES } from "@/server/fees/discount-schema";

type Values = { studentCode: string; feeTypeId: string; type: string; value: string; reason: string };

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function DiscountForm({
  action,
  feeTypes,
  initial,
}: {
  action: (prev: NamedFormState, formData: FormData) => Promise<NamedFormState>;
  feeTypes: { id: number; name: string }[];
  initial: Values;
}) {
  const t = useTranslations("discounts");
  const tf = useTranslations("academicForm");
  const te = useTranslations("academicErrors");
  const [state, formAction, pending] = useActionState(action, {});
  const v = (state.values as Values | undefined) ?? initial;
  const err = state.errors ?? {};
  const msg = (field: string) => err[field] && <p className="text-sm text-destructive">{te(`fees.${err[field]}`)}</p>;

  return (
    <form action={formAction} className="space-y-4" noValidate id="discount-form">
      <div key={state.at ?? 0} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="d-student">{t("studentCode")}</Label>
          <Input id="d-student" name="studentCode" defaultValue={v.studentCode} placeholder="2026-0001" className="font-mono" aria-invalid={!!err.studentCode} />
          {msg("studentCode")}
        </div>
        <div className="space-y-2">
          <Label htmlFor="d-fee">{t("feeType")}</Label>
          <select id="d-fee" name="feeTypeId" defaultValue={v.feeTypeId} aria-invalid={!!err.feeTypeId} className={selectClass}>
            <option value="">{t("allFees")}</option>
            {feeTypes.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          {msg("feeTypeId")}
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("kind")}</legend>
          <div className="flex gap-4">
            {DISCOUNT_TYPES.map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="radio" name="type" value={k} defaultChecked={v.type === k} className="size-4 accent-primary" />
                {t(`kinds.${k}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-2">
          <Label htmlFor="d-value">{t("value")}</Label>
          <Input id="d-value" name="value" defaultValue={v.value} inputMode="decimal" placeholder={t("valueHint")} aria-invalid={!!err.value} />
          {msg("value")}
        </div>
        <div className="space-y-2">
          <Label htmlFor="d-reason">{t("reason")}</Label>
          <Textarea id="d-reason" name="reason" defaultValue={v.reason} rows={2} maxLength={200} placeholder={t("reasonHint")} aria-invalid={!!err.reason} />
          {msg("reason")}
        </div>
      </div>
      {err.form && (
        <p role="alert" className="text-sm text-destructive">
          {te(`fees.${err.form}`)}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {t("added")}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? tf("saving") : t("add")}
      </Button>
    </form>
  );
}
