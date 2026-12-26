"use client";

// T2.21: pick the right class, section, roll (group and subjects for classes 9–12) — "check" shows
// "Class Six A, roll 12 → Class Nine B, roll 5, Science" and how many bills are made again; then
// "correct the class". While something keeps the student in their class, says what and what to do.
import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { AdmissionOptions } from "@/server/students/admission";
import type { ClassFixBlock } from "@/server/students/class-correction";
import type { ClassFixState } from "@/server/students/class-fix-actions";
import { EnrollmentPart, ErrorText, type Values } from "../../_components/student-fields";

type Props = {
  options: AdmissionOptions;
  initial: Values;
  blocked: Partial<Record<ClassFixBlock, number>>;
  action: (prev: ClassFixState, formData: FormData) => Promise<ClassFixState>;
};

export function ClassFixForm({ options, initial, blocked, action }: Props) {
  const t = useTranslations("classFix");
  const bn = useLocale() === "bn";
  const [state, formAction, pending] = useActionState(action, { at: 0 } as ClassFixState);
  const blocks = Object.entries(state.blocks ?? blocked) as [ClassFixBlock, number][];

  if (blocks.length) {
    return (
      <Card id="class-fix-blocked" className="border-destructive/40">
        <CardContent className="space-y-2 py-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-destructive"><CircleAlert className="size-4" />{t("blocked")}</p>
          <ul className="list-inside list-disc">
            {blocks.map(([k, n]) => <li key={k}>{t(`blocks.${k}`, { n })} — <span className="text-muted-foreground">{t(`todo.${k}`)}</span></li>)}
          </ul>
        </CardContent>
      </Card>
    );
  }
  const values = state.values ?? initial;
  const errors = state.errors ?? {};
  const p = state.plan;
  const place = (x: NonNullable<typeof p>["from"]) =>
    t("place", { cls: bn ? x.classBn : x.classEn, section: x.section, roll: x.roll }) + ((bn ? x.groupBn : x.groupEn) ? `, ${bn ? x.groupBn : x.groupEn}` : "");

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div key={state.at}>
        <EnrollmentPart options={options} values={values} errors={errors} />
      </div>
      {errors.form && <ErrorText code={errors.form} />}
      {p && (
        <Card id="class-fix-plan" className="border-emerald-600/40 bg-emerald-50/60 dark:bg-emerald-950/30">
          <CardContent className="space-y-2 py-4 text-sm">
            <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
              <span>{place(p.from)}</span>
              <ArrowRight className="size-4" aria-label={t("to")} />
              <span>{place(p.to)}</span>
            </p>
            <ul className="list-inside list-disc text-muted-foreground">
              <li>{p.rebill > 0 ? t("rebill", { n: p.rebill }) : t("noBills")}</li>
              {p.examFees > 0 && <li>{t("examFees", { n: p.examFees })}</li>}
              {p.kept > 0 && <li>{t("kept", { n: p.kept })}</li>}
              <li>{t("stays")}</li>
            </ul>
          </CardContent>
        </Card>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="step" value="check" variant={p ? "outline" : "default"} disabled={pending} id="class-fix-check">
          {pending ? t("checking") : t("check")}
        </Button>
        {p && (
          <Button type="submit" name="step" value="apply" disabled={pending} id="class-fix-apply">
            {t("apply")}
          </Button>
        )}
      </div>
    </form>
  );
}
