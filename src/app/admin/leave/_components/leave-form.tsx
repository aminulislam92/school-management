"use client";

// The leave application. For a staff member: their own (type, from, to, reason). For the admin
// (`staff` given): pick the person, and optionally approve it at once with a note.
// Selects are uncontrolled (CLAUDE.md); `key={state.at}` refills them after a refused save.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LeaveFormState } from "@/server/staff/leave-actions";
import { NOTE_MAX, REASON_MAX } from "@/server/staff/leave-schema";

type Option = { id: number; label: string };

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function LeaveForm({
  action,
  types,
  staff,
  minDate,
  maxDate,
  idPrefix = "leave",
}: {
  action: (prev: LeaveFormState, formData: FormData) => Promise<LeaveFormState>;
  types: Option[];
  staff?: Option[];
  minDate?: string;
  maxDate: string;
  idPrefix?: string;
}) {
  const t = useTranslations("leave");
  const tf = useTranslations("academicForm");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.errors ? (state.values ?? {}) : {};
  const err = state.errors ?? {};
  const fieldError = (k: string) => err[k] && <p className="text-sm text-destructive">{t(`errors.${err[k]}`)}</p>;
  const id = (k: string) => `${idPrefix}-${k}`;

  return (
    <form action={formAction} className="space-y-4" noValidate id={`${idPrefix}-form`}>
      <div key={state.at ?? 0} className="space-y-4">
        {staff && (
          <div className="space-y-2">
            <Label htmlFor={id("staffId")}>{t("staff")}</Label>
            <select id={id("staffId")} name="staffId" defaultValue={v.staffId ?? ""} aria-invalid={!!err.staffId} className={selectClass}>
              <option value="">{t("pickStaff")}</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            {fieldError("staffId")}
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor={id("typeId")}>{t("type")}</Label>
          <select id={id("typeId")} name="typeId" defaultValue={v.typeId ?? ""} aria-invalid={!!err.typeId} className={selectClass}>
            <option value="">{t("pickType")}</option>
            {types.map((ty) => (
              <option key={ty.id} value={ty.id}>
                {ty.label}
              </option>
            ))}
          </select>
          {fieldError("typeId")}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={id("from")}>{t("from")}</Label>
            <Input id={id("from")} type="date" name="from" defaultValue={v.from ?? ""} min={minDate} max={maxDate} aria-invalid={!!err.from} />
            {fieldError("from")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={id("to")}>{t("to")}</Label>
            <Input id={id("to")} type="date" name="to" defaultValue={v.to ?? ""} min={minDate} max={maxDate} aria-invalid={!!err.to} />
            <p className="text-xs text-muted-foreground">{t("toHint")}</p>
            {fieldError("to")}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={id("reason")}>{t("reason")}</Label>
          <Textarea id={id("reason")} name="reason" defaultValue={v.reason ?? ""} maxLength={REASON_MAX} rows={3} aria-invalid={!!err.reason} />
          {fieldError("reason")}
        </div>
        {staff && (
          <>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="approveNow" defaultChecked={v.approveNow === "on"} className="mt-0.5 size-4" />
              <span>
                {t("approveNow")}
                <span className="block text-xs text-muted-foreground">{t("approveNowHint")}</span>
              </span>
            </label>
            <div className="space-y-2">
              <Label htmlFor={id("note")}>{t("note")}</Label>
              <Input id={id("note")} name="note" defaultValue={v.note ?? ""} maxLength={NOTE_MAX} />
            </div>
          </>
        )}
      </div>
      {err.form && (
        <p role="alert" className="text-sm text-destructive">
          {t(`errors.${err.form}`)}
        </p>
      )}
      {state.done && (
        <div role="status" className="space-y-1 text-sm">
          <p className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {state.done.approved ? t("savedApproved", { days: state.done.days }) : t("saved", { days: state.done.days })}
          </p>
          {state.done.over > 0 && (
            <p className="flex items-center gap-1 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="size-4" />
              {t("overQuota", { n: state.done.over })}
            </p>
          )}
        </div>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? tf("saving") : staff ? t("submitFor") : t("submit")}
      </Button>
    </form>
  );
}
