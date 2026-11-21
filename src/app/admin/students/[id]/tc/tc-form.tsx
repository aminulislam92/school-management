"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TcFormState } from "@/server/students/leaving-actions";
import { CONDUCTS, LEAVE_KINDS, TC_REASONS } from "@/server/students/leaving-schema";

type Props = {
  studentId: number;
  today: string;
  action: (prev: TcFormState, formData: FormData) => Promise<TcFormState>;
  dues: string | null; // "৳১,৬৫০" when fees are unpaid: the TC then needs a tick
};

export function TcForm({ studentId, today, action, dues }: Props) {
  const t = useTranslations("tcPage");
  const te = useTranslations("tcErrors");
  const [state, formAction, pending] = useActionState(action, {});
  const values = state.values ?? { kind: "TC", leftOn: today, reason: "", conduct: "" };
  const [kind, setKind] = useState(values.kind ?? "TC");
  const errors = state.errors ?? {};
  const reason = useRef<HTMLInputElement>(null);
  const error = (name: string) =>
    errors[name] && (
      <p id={`${name}-error`} role="alert" className="text-sm text-destructive">
        {te(errors[name].split(":")[0], { n: errors[name].split(":")[1] ?? "" })}
      </p>
    );

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <fieldset key={`k${state.at ?? 0}`} className="space-y-2" id="leave-kind">
        <legend className="text-sm font-medium">{t("kind")}</legend>
        <div className="flex flex-wrap gap-2">
          {LEAVE_KINDS.map((k) => (
            <label key={k} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
              <input type="radio" name="kind" value={k} defaultChecked={(values.kind ?? "TC") === k} onChange={() => setKind(k)} className="size-4 accent-primary" />
              {t(`kinds.${k}`)}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground" id="kind-hint">{t(`kindHints.${kind}`)}</p>
        {error("kind")}
      </fieldset>
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <div className="space-y-2">
          <Label htmlFor="leftOn">{t("leftOn")}</Label>
          <Input id="leftOn" name="leftOn" type="date" max={today} defaultValue={values.leftOn} aria-invalid={!!errors.leftOn} />
          {error("leftOn")}
        </div>
        <div className="space-y-2">
          <Label htmlFor="reason">{t("reason")}</Label>
          <Input ref={reason} id="reason" name="reason" maxLength={200} defaultValue={values.reason} placeholder={t("reasonHint")} aria-invalid={!!errors.reason} />
          {/* One click fills in a common reason; it can still be edited. */}
          <div className="flex flex-wrap gap-1.5">
            {TC_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                className="rounded-full border px-2.5 py-0.5 text-xs hover:bg-muted"
                onClick={() => {
                  if (reason.current) reason.current.value = t(`reasons.${r}`);
                }}
              >
                {t(`reasons.${r}`)}
              </button>
            ))}
          </div>
          {error("reason")}
        </div>
        {/* T13.3: only a TC gets a certificate, which says this */}
        {kind === "TC" && (
          <div className="space-y-2 sm:col-span-2" id="conduct-box">
            <Label htmlFor="conduct">{t("conduct")}</Label>
            <Input id="conduct" name="conduct" maxLength={60} list="conducts" defaultValue={values.conduct ?? ""} placeholder={t("conductHint")} className="max-w-xs" aria-invalid={!!errors.conduct} />
            <datalist id="conducts">{CONDUCTS.map((c) => <option key={c} value={c} />)}</datalist>
            <p className="text-xs text-muted-foreground">{t("certificateNote")}</p>
            {error("conduct")}
          </div>
        )}
      </div>
      {dues && (
        <label className="flex items-start gap-2 rounded-md border border-destructive/40 p-3 text-sm" id="dues-ok">
          <input type="checkbox" name="duesOk" value="1" className="mt-0.5 size-4 accent-destructive" aria-invalid={!!errors.dues} />
          <span>{t("dues.ok", { amount: dues })}</span>
        </label>
      )}
      {error("dues")}
      {error("form")}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending ? t("saving") : t("submit")}
        </Button>
        <Link href={`/admin/students/${studentId}`} className={buttonVariants({ variant: "ghost" })}>
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}
