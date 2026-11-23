"use client";

// The kind (experience / service), the last working day (for someone who left), what it is for
// and a word on their work (T13.6). useActionState; the fields stay uncontrolled (the radio
// tracked with onChange) and come back after a failed save.
import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PURPOSES } from "@/server/certificates/attestation-schema";
import type { CertificateFormState } from "@/server/certificates/certificate-actions";
import { STAFF_CERTIFICATE_KINDS, STAFF_CONDUCTS } from "@/server/certificates/staff-certificate-schema";

type Props = {
  staffId: number;
  active: boolean;
  action: (prev: CertificateFormState, formData: FormData) => Promise<CertificateFormState>;
};

export function StaffCertificateForm({ staffId, active, action }: Props) {
  const t = useTranslations("staffCertificatePage");
  const [state, formAction, pending] = useActionState(action, {});
  const v = { kind: active ? "STAFF_SERVICE" : "STAFF_EXPERIENCE", until: "", purpose: "", conduct: "", ...state.values };
  const [kind, setKind] = useState(v.kind);
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-sm text-destructive" data-error={k}>{t(`errors.${state.errors[k]}`)}</p>;
  return (
    <form action={formAction} className="space-y-4" noValidate id="staff-certificate-form">
      <fieldset key={`k${state.at ?? 0}`} className="space-y-2">
        <legend className="text-sm font-medium">{t("kind")}</legend>
        <div className="flex flex-wrap gap-2">
          {STAFF_CERTIFICATE_KINDS.map((k) => (
            <label key={k} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5 has-disabled:opacity-50">
              <input type="radio" name="kind" value={k} defaultChecked={v.kind === k} disabled={k === "STAFF_SERVICE" && !active} onChange={() => setKind(k)} className="size-4 accent-primary" />
              {t(`kinds.${k}`)}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{active ? t(`hints.${kind}`) : t("inactiveHint")}</p>
        {err("kind")}
      </fieldset>
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-2">
        {!active && (
          <div className="space-y-1.5">
            <Label htmlFor="s-until">{t("until")}</Label>
            <Input id="s-until" name="until" type="date" defaultValue={v.until} required />
            <p className="text-xs text-muted-foreground">{t("untilHint")}</p>
            {err("until")}
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="s-conduct">{t("conduct")}</Label>
          <Input id="s-conduct" name="conduct" maxLength={60} list="s-conducts" defaultValue={v.conduct} placeholder={t("conductHint")} />
          <datalist id="s-conducts">{STAFF_CONDUCTS.map((c) => <option key={c} value={c} />)}</datalist>
          {err("conduct")}
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="s-purpose">{t("purpose")}</Label>
          <Input id="s-purpose" name="purpose" maxLength={100} list="s-purposes" defaultValue={v.purpose} placeholder={t("purposeHint")} />
          <datalist id="s-purposes">{PURPOSES.map((p) => <option key={p} value={p} />)}</datalist>
          {err("purpose")}
        </div>
      </div>
      {err("form")}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>{pending ? t("saving") : t("submit")}</Button>
        <Link href={`/admin/staff/${staffId}`} className={buttonVariants({ variant: "ghost" })}>{t("cancel")}</Link>
      </div>
    </form>
  );
}
