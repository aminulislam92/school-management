"use client";

// The testimonial's facts (T13.4). useActionState; the fields stay uncontrolled and come back
// from state.values after a failed save (key={state.at}).
import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CertificateFormState } from "@/server/certificates/certificate-actions";
import { EDUCATION_BOARDS, TESTIMONIAL_EXAMS } from "@/server/certificates/testimonial-schema";
import { CONDUCTS } from "@/server/students/leaving-schema";
import { selectClass } from "../../_components/student-fields";

type Props = {
  studentId: number;
  initial: Record<string, string>;
  action: (prev: CertificateFormState, formData: FormData) => Promise<CertificateFormState>;
};

export function TestimonialForm({ studentId, initial, action }: Props) {
  const t = useTranslations("testimonialPage");
  const tb = useTranslations("schools.boards");
  const [state, formAction, pending] = useActionState(action, {});
  const v = { ...initial, ...state.values };
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-sm text-destructive" data-error={k}>{t(`errors.${state.errors[k]}`)}</p>;
  const field = (k: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`t-${k}`}>{t(`f.${k}`)}</Label>
      <Input id={`t-${k}`} name={k} defaultValue={v[k] ?? ""} aria-invalid={!!state.errors?.[k]} {...props} />
      {err(k)}
    </div>
  );
  return (
    <form action={formAction} className="space-y-4" noValidate id="testimonial-form">
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="t-exam">{t("f.exam")}</Label>
          <select id="t-exam" name="exam" defaultValue={v.exam} className={selectClass}>
            {TESTIMONIAL_EXAMS.map((x) => <option key={x} value={x}>{t(`exams.${x}`)}</option>)}
          </select>
          {err("exam")}
        </div>
        {field("year", { inputMode: "numeric", maxLength: 4 })}
        <div className="space-y-1.5">
          <Label htmlFor="t-board">{t("f.board")}</Label>
          <select id="t-board" name="board" defaultValue={v.board} className={selectClass} aria-invalid={!!state.errors?.board}>
            <option value="">{t("pick")}</option>
            {EDUCATION_BOARDS.map((b) => <option key={b} value={b}>{tb(b)}</option>)}
          </select>
          {err("board")}
        </div>
        {field("session", { placeholder: "2022-23" })}
        {field("roll", { inputMode: "numeric", maxLength: 10 })}
        {field("regNo", { inputMode: "numeric", maxLength: 12 })}
        {field("group", { placeholder: t("groupHint") })}
        {field("gpa", { inputMode: "decimal", maxLength: 4, placeholder: "5.00" })}
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="t-conduct">{t("f.conduct")}</Label>
          <Input id="t-conduct" name="conduct" maxLength={60} list="t-conducts" defaultValue={v.conduct ?? ""} placeholder={t("conductHint")} className="max-w-xs" />
          <datalist id="t-conducts">{CONDUCTS.map((c) => <option key={c} value={c} />)}</datalist>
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
