"use client";

// Transport (T17.1): the vehicle form and the route form (with its stops, one a line). Uncontrolled
// fields keyed by the save; selects stay uncontrolled; what was typed comes back after a refused save.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { TransportFormState } from "@/server/transport/transport-actions";
import { MAX_SEATS, MAX_STOPS, VEHICLE_KINDS, VEHICLE_PAPERS } from "@/server/transport/transport-schema";

const SELECT = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";
type Action = (p: TransportFormState, f: FormData) => Promise<TransportFormState>;

/** "stops:3" → the message with the line; other keys as they are. */
function useErrorText() {
  const t = useTranslations("transport.errors");
  return (e: string) => {
    const cut = e.indexOf(":");
    const [key, n] = cut < 0 ? [e, ""] : [e.slice(0, cut), e.slice(cut + 1)];
    if (key === "stops" || key === "stopTwice" || key === "tooManyStops" || key === "seatsBelow" || key === "ridersNeedVehicle") return t(key, { n: Number(n) });
    if (key === "stopInUse") return t("stopInUse", { name: n });
    return t.has(key) ? t(key) : key;
  };
}

function Saved({ show }: { show?: boolean }) {
  const t = useTranslations("transport");
  return show ? <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("saved")}</p> : null;
}

export function VehicleForm({ action, id, saved }: { action: Action; id?: number; saved: Record<string, string> }) {
  const t = useTranslations("transport");
  const why = useErrorText();
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? saved;
  const k = state.at ?? 0;
  const field = (name: string, opts: { max?: number; type?: string; ph?: string; numeric?: boolean; wide?: boolean } = {}) => (
    <div className={cn("space-y-1.5", opts.wide && "md:col-span-2")}>
      <Label htmlFor={`vh-${name}`}>{t(`fields.${name}`)}</Label>
      <Input key={`${name}-${k}`} id={`vh-${name}`} name={name} type={opts.type} defaultValue={v[name] ?? ""} maxLength={opts.max} placeholder={opts.ph} inputMode={opts.numeric ? "numeric" : undefined} aria-invalid={state.error === name} />
    </div>
  );
  return (
    <form action={formAction} className="space-y-6" id="vehicle-form" noValidate>
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        {field("number", { max: 40, ph: t("hints.number") })}
        <div className="space-y-1.5">
          <Label htmlFor="vh-kind">{t("fields.kind")}</Label>
          <select key={`kind-${k}`} id="vh-kind" name="kind" defaultValue={v.kind || "BUS"} className={SELECT}>
            {VEHICLE_KINDS.map((x) => <option key={x} value={x}>{t(`kinds.${x}`)}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="vh-seats">{t("fields.seats")}</Label>
          <Input key={`seats-${k}`} id="vh-seats" name="seats" defaultValue={v.seats ?? ""} inputMode="numeric" className="w-28" aria-invalid={state.error === "seats"} />
          <p className="text-xs text-muted-foreground">{t("hints.seats", { max: MAX_SEATS })}</p>
        </div>
      </div>
      <fieldset className="grid gap-4 rounded-md border p-4 md:grid-cols-2">
        <legend className="px-1 text-sm font-medium">{t("crewTitle")}</legend>
        {field("driverName", { max: 100 })}
        {field("driverPhone", { max: 15, ph: "01XXXXXXXXX", numeric: true })}
        {field("helperName", { max: 100 })}
        {field("helperPhone", { max: 15, ph: "01XXXXXXXXX", numeric: true })}
      </fieldset>
      <fieldset className="grid gap-4 rounded-md border p-4 md:grid-cols-2">
        <legend className="px-1 text-sm font-medium">{t("papersTitle")}</legend>
        {VEHICLE_PAPERS.map((p) => <div key={p}>{field(p, { type: "date" })}</div>)}
        <p className="text-xs text-muted-foreground md:col-span-2">{t("hints.papers")}</p>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="vh-notes">{t("fields.notes")}</Label>
        <Textarea key={`notes-${k}`} id="vh-notes" name="notes" rows={2} maxLength={300} defaultValue={v.notes ?? ""} />
      </div>
      {id ? (
        <label key={`active-${k}`} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={v.isActive === "on"} className="size-4" />
          {t("fields.vehicleActive")}
        </label>
      ) : null}
      {state.error && <p role="alert" className="text-sm text-destructive">{why(state.error)}</p>}
      <Saved show={state.done} />
      <Button type="submit" disabled={pending} id="vehicle-save"><Save className="size-4" />{id ? t("save") : t("addVehicle")}</Button>
    </form>
  );
}

export function RouteForm({ action, id, saved, vehicles }: { action: Action; id?: number; saved: Record<string, string>; vehicles: { id: number; label: string }[] }) {
  const t = useTranslations("transport");
  const why = useErrorText();
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? saved;
  const k = state.at ?? 0;
  const err = (name: string) => state.error === name || (name === "stops" && /^(stops|stopTwice|tooManyStops):/.test(state.error ?? ""));
  return (
    <form action={formAction} className="space-y-6" id="route-form" noValidate>
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rt-name">{t("fields.name")}</Label>
          <Input key={`name-${k}`} id="rt-name" name="name" defaultValue={v.name ?? ""} maxLength={80} placeholder={t("hints.name")} aria-invalid={err("name")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rt-vehicle">{t("fields.vehicleId")}</Label>
          <select key={`vehicle-${k}`} id="rt-vehicle" name="vehicleId" defaultValue={v.vehicleId ?? ""} className={SELECT} aria-invalid={err("vehicleId")}>
            <option value="">{t("noVehicle")}</option>
            {vehicles.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rt-morning">{t("fields.morningStart")}</Label>
          <Input key={`ms-${k}`} id="rt-morning" name="morningStart" defaultValue={v.morningStart ?? ""} placeholder="06:45" className="w-28" aria-invalid={err("morningStart")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rt-afternoon">{t("fields.afternoonStart")}</Label>
          <Input key={`as-${k}`} id="rt-afternoon" name="afternoonStart" defaultValue={v.afternoonStart ?? ""} placeholder="13:30" className="w-28" aria-invalid={err("afternoonStart")} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rt-stops">{t("fields.stops")}</Label>
        <Textarea key={`stops-${k}`} id="rt-stops" name="stops" rows={8} defaultValue={v.stops ?? ""} placeholder={t("hints.stopsPh")} className="font-mono text-sm" aria-invalid={err("stops")} />
        <p className="text-xs text-muted-foreground">{t("hints.stops", { max: MAX_STOPS })}</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rt-notes">{t("fields.notes")}</Label>
        <Textarea key={`notes-${k}`} id="rt-notes" name="notes" rows={2} maxLength={300} defaultValue={v.notes ?? ""} />
      </div>
      {id ? (
        <label key={`active-${k}`} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={v.isActive === "on"} className="size-4" />
          {t("fields.routeActive")}
        </label>
      ) : null}
      {state.error && <p role="alert" className="text-sm text-destructive">{why(state.error)}</p>}
      <Saved show={state.done} />
      <Button type="submit" disabled={pending} id="route-save"><Save className="size-4" />{id ? t("save") : t("addRoute")}</Button>
    </form>
  );
}
