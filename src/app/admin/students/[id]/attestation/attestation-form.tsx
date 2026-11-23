"use client";

// The kind (studying / character), what it is for and the conduct (T13.5). useActionState; the
// fields stay uncontrolled (the radio tracked with onChange) and come back after a failed save.
import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CertificateFormState } from "@/server/certificates/certificate-actions";
import { ATTESTATION_KINDS, PURPOSES } from "@/server/certificates/attestation-schema";
import { CONDUCTS } from "@/server/students/leaving-schema";

type Props = {
  studentId: number;
  studying: boolean;
  initialKind: "STUDYING" | "CHARACTER";
  action: (prev: CertificateFormState, formData: FormData) => Promise<CertificateFormState>;
};

export function AttestationForm({ studentId, studying, initialKind, action }: Props) {
  const t = useTranslations("attestationPage");
  const [state, formAction, pending] = useActionState(action, {});
  const v = { kind: initialKind, purpose: "", conduct: "", ...state.values };
  const [kind, setKind] = useState(v.kind);
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-sm text-destructive" data-error={k}>{t(`errors.${state.errors[k]}`)}</p>;
  return (
    <form action={formAction} className="space-y-4" noValidate id="attestation-form">
      <fieldset key={`k${state.at ?? 0}`} className="space-y-2">
        <legend className="text-sm font-medium">{t("kind")}</legend>
        <div className="flex flex-wrap gap-2">
          {ATTESTATION_KINDS.map((k) => (
            <label key={k} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5 has-disabled:opacity-50">
              <input type="radio" name="kind" value={k} defaultChecked={v.kind === k} disabled={k === "STUDYING" && !studying} onChange={() => setKind(k)} className="size-4 accent-primary" />
              {t(`kinds.${k}`)}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{studying ? t(`hints.${kind}`) : t("notStudyingHint")}</p>
        {err("kind")}
      </fieldset>
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="a-purpose">{t("purpose")}</Label>
          <Input id="a-purpose" name="purpose" maxLength={100} list="a-purposes" defaultValue={v.purpose} placeholder={t("purposeHint")} />
          <datalist id="a-purposes">{PURPOSES.map((p) => <option key={p} value={p} />)}</datalist>
          {err("purpose")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="a-conduct">{t("conduct")}</Label>
          <Input id="a-conduct" name="conduct" maxLength={60} list="a-conducts" defaultValue={v.conduct} placeholder={t("conductHint")} />
          <datalist id="a-conducts">{CONDUCTS.map((c) => <option key={c} value={c} />)}</datalist>
          {err("conduct")}
        </div>
      </div>
      {err("form")}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>{pending ? t("saving") : t("submit")}</Button>
        <Link href={`/admin/students/${studentId}`} className={buttonVariants({ variant: "ghost" })}>{t("cancel")}</Link>
      </div>
    </form>
  );
}
