"use client";

// The transport fee (T17.3): one route's fee a month and its stops' own fees; billing up to this
// month. Uncontrolled fields keyed by the save; what was typed comes back after a refused save.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, ReceiptText, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BillState, RouteFeeState } from "@/server/transport/fee-actions";

type Route = { id: number; name: string; fee: string | null; riders: number; stops: { id: number; name: string; fee: string | null }[] };

export function RouteFeeForm({ action, route }: { action: (p: RouteFeeState, f: FormData) => Promise<RouteFeeState>; route: Route }) {
  const t = useTranslations("transportFees");
  const [state, formAction, pending] = useActionState(action, {});
  const saved: Record<string, string> = { fee: route.fee ?? "", ...Object.fromEntries(route.stops.map((s) => [`stop:${s.id}`, s.fee ?? ""])) };
  const v = state.values ?? saved;
  const k = state.at ?? 0;
  const bad = (name: string) => state.error === name || state.error === `stopFee:${name.slice(5)}`;
  return (
    <form action={formAction} className="space-y-3" data-route-fee={route.id}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-40 font-medium">{route.name}</span>
        <span className="text-xs text-muted-foreground">{t("riders", { n: route.riders })}</span>
        <label className="ml-auto flex items-center gap-2 text-sm">
          {t("routeFee")}
          <Input key={`f-${k}`} name="fee" defaultValue={v.fee ?? ""} inputMode="decimal" placeholder="800" className="h-8 w-28" aria-invalid={bad("fee")} />
        </label>
      </div>
      {route.stops.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {route.stops.map((s) => (
            <label key={s.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm">
              <span>{s.name}</span>
              <Input key={`s${s.id}-${k}`} name={`stop:${s.id}`} defaultValue={v[`stop:${s.id}`] ?? ""} inputMode="decimal" placeholder={t("sameAsRoute")} className="h-8 w-28" aria-invalid={bad(`stop:${s.id}`)} />
            </label>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" variant="secondary" disabled={pending}><Save className="size-4" />{t("save")}</Button>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error === "notFound" ? t("notFound") : t("badAmount")}</p>}
        {state.done && <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</p>}
      </div>
    </form>
  );
}

export function BillTransportForm({ action, count }: { action: (p: BillState, f: FormData) => Promise<BillState>; count: number }) {
  const t = useTranslations("transportFees");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3" id="transport-bill">
      <Button type="submit" disabled={pending || count === 0}><ReceiptText className="size-4" />{t("bill", { n: count })}</Button>
      {state.at && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("billed", { n: state.made ?? 0, total: Number(state.total ?? 0) })}</p>}
    </form>
  );
}
