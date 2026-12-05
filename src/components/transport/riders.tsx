"use client";

// Who rides a route (T17.2): add a rider (Student ID, stop, first day), and each rider's row —
// another stop, or end the ride on a day. Uncontrolled fields keyed by the save; selects stay
// uncontrolled.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, LogOut, MoveRight, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RiderState, TransportFormState } from "@/server/transport/transport-actions";

const SELECT = "h-9 rounded-md border bg-transparent px-2 text-sm";
type Stop = { id: number; name: string };

function useWhy() {
  const t = useTranslations("transport.riderErrors");
  return (e: string) => {
    const cut = e.indexOf(":");
    const [key, rest] = cut < 0 ? [e, ""] : [e.slice(0, cut), e.slice(cut + 1)];
    if (key === "already") return t("already", { route: rest });
    if (key === "full") return t("full", { n: Number(rest) });
    return t.has(key) ? t(key) : key;
  };
}

export function AddRiderForm({ action, stops, today, full }: { action: (p: TransportFormState, f: FormData) => Promise<TransportFormState>; stops: Stop[]; today: string; full: boolean }) {
  const t = useTranslations("transport");
  const why = useWhy();
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? {};
  const k = state.at ?? 0;
  return (
    <form action={formAction} className="space-y-3" id="rider-add" noValidate>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="rd-code">{t("riderFields.studentCode")}</Label>
          <Input key={`c-${k}`} id="rd-code" name="studentCode" defaultValue={v.studentCode ?? ""} className="w-44" autoFocus aria-invalid={state.error === "studentCode" || state.error === "notStudying"} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rd-stop">{t("riderFields.stopId")}</Label>
          <select key={`s-${k}`} id="rd-stop" name="stopId" defaultValue={v.stopId ?? ""} className={SELECT} aria-invalid={state.error === "stopId"}>
            <option value="">—</option>
            {stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rd-from">{t("riderFields.startedOn")}</Label>
          <Input key={`f-${k}`} id="rd-from" name="startedOn" type="date" defaultValue={v.startedOn || today} className="w-44" aria-invalid={state.error === "startedOn"} />
        </div>
        <Button type="submit" disabled={pending || full} id="rider-add-save"><UserPlus className="size-4" />{t("addRider")}</Button>
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{why(state.error)}</p>}
      {state.done && <p role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" />{t("riderAdded")}</p>}
    </form>
  );
}

export function RiderRow({ action, stops, stopId, today, children }: { action: (p: RiderState, f: FormData) => Promise<RiderState>; stops: Stop[]; stopId: number; today: string; children: React.ReactNode }) {
  const t = useTranslations("transport");
  const why = useWhy();
  const [state, formAction, pending] = useActionState(action, {});
  const k = state.at ?? 0;
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2 text-sm">
      <div className="min-w-48 flex-1">{children}</div>
      <select key={`s-${k}`} name="stopId" defaultValue={stopId} className={SELECT} aria-label={t("riderFields.stopId")}>
        {stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <Button type="submit" name="intent" value="move" size="sm" variant="outline" disabled={pending}><MoveRight className="size-4" />{t("moveRider")}</Button>
      <Input key={`e-${k}`} name="endedOn" type="date" defaultValue={today} className="h-8 w-40" aria-label={t("riderFields.endedOn")} />
      <Button type="submit" name="intent" value="end" size="sm" variant="outline" disabled={pending}><LogOut className="size-4" />{t("endRider")}</Button>
      {state.error && <p role="alert" className="w-full text-destructive">{why(state.error)}</p>}
      {state.done === "moved" && <p role="status" className="w-full text-emerald-700 dark:text-emerald-400">{t("riderMoved")}</p>}
    </form>
  );
}
