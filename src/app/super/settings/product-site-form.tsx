"use client";

// /super/settings: the product website's price per student, yearly free months, phone and email.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveProductSiteAction, type ProductSiteState } from "@/server/product/product-actions";
import { FREE_MONTHS_MAX, PRICE_MAX, type ProductSiteField } from "@/server/product/product-site-schema";

export function ProductSiteForm({ saved }: { saved: Record<ProductSiteField, string> }) {
  const t = useTranslations("superSettingsProduct");
  const [state, action, pending] = useActionState<ProductSiteState, FormData>(saveProductSiteAction, {});
  const v = state.values ?? saved;
  const k = state.at ?? 0;
  const bad = (f: ProductSiteField) => state.error === f;
  return (
    <form action={action} className="space-y-3" id="product-site-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ps-price">{t("pricePerStudent")}</Label>
          <Input key={`p-${k}`} id="ps-price" name="pricePerStudent" type="number" min={1} max={PRICE_MAX} defaultValue={v.pricePerStudent} aria-invalid={bad("pricePerStudent")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ps-free">{t("yearFreeMonths")}</Label>
          <Input key={`f-${k}`} id="ps-free" name="yearFreeMonths" type="number" min={0} max={FREE_MONTHS_MAX} defaultValue={v.yearFreeMonths} aria-invalid={bad("yearFreeMonths")} aria-describedby="ps-free-hint" />
          <p id="ps-free-hint" className="text-xs text-muted-foreground">{t("yearFreeMonthsHint")}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ps-phone">{t("salesPhone")}</Label>
          <Input key={`ph-${k}`} id="ps-phone" name="salesPhone" inputMode="tel" maxLength={20} defaultValue={v.salesPhone} aria-invalid={bad("salesPhone")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ps-email">{t("salesEmail")}</Label>
          <Input key={`e-${k}`} id="ps-email" name="salesEmail" type="email" maxLength={120} defaultValue={v.salesEmail} aria-invalid={bad("salesEmail")} />
        </div>
      </div>
      {state.error && <p role="alert" className="text-xs text-destructive">{t(`errors.${state.error}`)}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          <Save className="size-3.5" />
          {t("save")}
        </Button>
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}
