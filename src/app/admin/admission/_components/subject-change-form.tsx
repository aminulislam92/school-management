"use client";

// T10.10: the office changes an application's subjects (the parent's preference) before admission:
// the same boxes and rules as the parent's form (SubjectPick). useActionState; the boxes start
// again from what was saved (key) after each answer.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { SubjectPick } from "@/app/admission/_components/subject-pick";
import type { SubjectChangeState } from "@/server/admission/application-subjects-actions";
import type { ElectiveRule, OfferedElective } from "@/server/services/electives";

type Props = {
  offered: OfferedElective[];
  rule: ElectiveRule | null;
  ids: string;
  fourth: string;
  action: (prev: SubjectChangeState, f: FormData) => Promise<SubjectChangeState>;
};

export function SubjectChangeForm({ offered, rule, ids, fourth, action }: Props) {
  const t = useTranslations("onlineAdmission.subjects");
  const ta = useTranslations("apply");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? { electiveSubjectIds: ids, optionalSubjectId: fourth };
  const err = (k: string) => state.errors?.[k] && <p role="alert" className="text-sm text-destructive" data-error={k}>{ta(`errors.${state.errors[k]}`)}</p>;
  return (
    <form action={formAction} className="space-y-3" id="subject-change">
      <SubjectPick key={state.at ?? 0} offered={offered} rule={rule} initialIds={v.electiveSubjectIds} initialFourth={v.optionalSubjectId} error={err} note={false} />
      {state.errors?.form && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.errors.form}`)}</p>}
      {state.done && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{t("saved")}</p>}
      <Button type="submit" size="sm" disabled={pending}>{pending ? t("saving") : t("save")}</Button>
    </form>
  );
}
