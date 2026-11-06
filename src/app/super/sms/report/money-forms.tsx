"use client";

// Forms for SMS money: the credit price, a new package, and (on a school's page) selling
// credits. Uncontrolled fields; a failed save gives the values back.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SmsFormState } from "@/server/super/sms-actions";

type Action = (prev: SmsFormState, formData: FormData) => Promise<SmsFormState>;
const select = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function Done({ show, text }: { show?: boolean; text: string }) {
  return show ? (
    <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="size-4" />
      {text}
    </span>
  ) : null;
}

export function PriceForm({ action, pricePaisa }: { action: Action; pricePaisa: number }) {
  const t = useTranslations("smsMoney");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3" id="price-form">
      <div key={state.at ?? 0} className="space-y-1.5">
        <Label htmlFor="price">{t("creditPrice")}</Label>
        <Input id="price" name="price" inputMode="decimal" defaultValue={state.values?.price ?? (pricePaisa / 100).toFixed(2)} className="w-28" aria-invalid={!!state.errors?.price} />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        <Save className="size-3.5" />
        {t("save")}
      </Button>
      <Done show={state.done} text={t("saved")} />
      {state.errors?.price && <span role="alert" className="text-xs text-destructive">{t("errors.price")}</span>}
    </form>
  );
}

export function PackageForm({ action }: { action: Action }) {
  const t = useTranslations("smsMoney");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values;
  const err = (f: string) => state.errors?.[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors[f]}`)}</p>;
  return (
    <form action={formAction} className="space-y-3" id="package-form">
      <div key={state.at ?? 0} className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="pk-name">{t("packageName")}</Label>
          <Input id="pk-name" name="name" defaultValue={v?.name ?? ""} placeholder={t("packagePlaceholder")} aria-invalid={!!state.errors?.name} />
          {err("name")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pk-credits">{t("credits")}</Label>
          <Input id="pk-credits" name="credits" inputMode="numeric" defaultValue={v?.credits ?? ""} aria-invalid={!!state.errors?.credits} />
          {err("credits")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pk-price">{t("packagePrice")}</Label>
          <Input id="pk-price" name="price" inputMode="decimal" defaultValue={v?.price ?? ""} aria-invalid={!!state.errors?.price} />
          {err("price")}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Plus className="size-3.5" />
          {t("addPackage")}
        </Button>
        <Done show={state.done} text={t("saved")} />
      </div>
    </form>
  );
}

export function SellCreditsForm({ action, packages }: { action: Action; packages: { id: number; name: string; credits: number; pricePaisa: number }[] }) {
  const t = useTranslations("smsMoney");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values;
  const [pick, setPick] = useState(v?.package ?? (packages[0] ? String(packages[0].id) : "custom"));
  const taka = (p: number) => format.number(p / 100, { style: "currency", currency: "BDT" });
  const err = (f: string) => state.errors?.[f] && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors[f]}`)}</p>;
  return (
    <form action={formAction} className="space-y-3" id="sell-form">
      <div key={state.at ?? 0} className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="sell-package">{t("package")}</Label>
          <select id="sell-package" name="package" defaultValue={pick} onChange={(e) => setPick(e.target.value)} className={select}>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>{t("packageOption", { name: p.name, credits: p.credits, price: taka(p.pricePaisa) })}</option>
            ))}
            <option value="custom">{t("custom")}</option>
          </select>
          {err("package")}
        </div>
        {pick === "custom" && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="sell-credits">{t("credits")}</Label>
              <Input id="sell-credits" name="credits" inputMode="numeric" defaultValue={v?.credits ?? ""} aria-invalid={!!state.errors?.credits} />
              <p className="text-xs text-muted-foreground">{t("negativeHint")}</p>
              {err("credits")}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sell-amount">{t("paid")}</Label>
              <Input id="sell-amount" name="amount" inputMode="decimal" defaultValue={v?.amount ?? ""} aria-invalid={!!state.errors?.amount} />
              {err("amount")}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="sell-note">{t("note")}</Label>
          <Input id="sell-note" name="note" maxLength={200} defaultValue={v?.note ?? ""} placeholder={t("notePlaceholder")} aria-invalid={!!state.errors?.note} />
          {err("note")}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="sell-submit">
          <Plus className="size-4" />
          {t("sell")}
        </Button>
        <Done show={state.done} text={t("sold", { balance: Number(state.detail ?? 0) })} />
      </div>
    </form>
  );
}
