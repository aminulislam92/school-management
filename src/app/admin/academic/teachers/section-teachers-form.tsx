"use client";

// One section's card body: class teacher + a teacher for each subject, saved together.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { SectionTeachersState } from "@/server/academic/teacher-actions";

export type StaffOption = { id: number; label: string; isActive: boolean };
type Subject = { id: number; code: string; name: string; staffId: number | null };

const selectClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function SectionTeachersForm({
  action,
  sectionId,
  staff,
  classTeacherId,
  subjects,
}: {
  action: (prev: SectionTeachersState, formData: FormData) => Promise<SectionTeachersState>;
  sectionId: number;
  staff: StaffOption[];
  classTeacherId: number | null;
  subjects: Subject[];
}) {
  const t = useTranslations("teachersPage");
  const te = useTranslations("academicErrors");
  const [state, formAction, pending] = useActionState(action, {});
  // After a failed save React resets the form: put back what was picked. Otherwise show what is saved.
  const initial = (name: string, saved: number | null) => (state.error ? state.values?.[name] : undefined) ?? (saved ? String(saved) : "");
  // New key = the select is re-created with a fresh defaultValue: after every save, and when the
  // saved value changes from outside (e.g. "copy from last session").
  const keyOf = (saved: number | null) => `${state.at ?? 0}:${saved ?? ""}`;

  // A switched-off person stays in the list only where they still hold the slot.
  const options = (current: number | null) => (
    <>
      <option value="">{t("nobody")}</option>
      {staff
        .filter((s) => s.isActive || s.id === current)
        .map((s) => (
          <option key={s.id} value={s.id}>
            {s.isActive ? s.label : `${s.label} (${t("inactive")})`}
          </option>
        ))}
    </>
  );

  return (
    <form action={formAction} className="space-y-3" data-section-form={sectionId}>
      <div className="grid gap-1.5 sm:grid-cols-[10rem_1fr] sm:items-center">
        <Label htmlFor={`ct-${sectionId}`} className="font-medium">
          {t("classTeacher")}
        </Label>
        <select key={keyOf(classTeacherId)} id={`ct-${sectionId}`} name="classTeacher" defaultValue={initial("classTeacher", classTeacherId)} className={selectClass}>
          {options(classTeacherId)}
        </select>
      </div>

      {subjects.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noSubjects")}</p>
      ) : (
        <div className="space-y-1.5 border-t pt-3">
          <p className="text-xs font-medium text-muted-foreground">{t("subjectTeachers")}</p>
          {subjects.map((s) => (
            <div key={s.id} className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:items-center">
              <Label htmlFor={`st-${sectionId}-${s.id}`} className="text-sm font-normal">
                <span className="font-mono text-xs text-muted-foreground">{s.code}</span> {s.name}
              </Label>
              <select key={keyOf(s.staffId)} id={`st-${sectionId}-${s.id}`} name={`subject:${s.id}`} defaultValue={initial(`subject:${s.id}`, s.staffId)} className={selectClass}>
                {options(s.staffId)}
              </select>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" size="sm" disabled={pending}>
          {t("save")}
        </Button>
        {state.done && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t(state.done)}
          </span>
        )}
        {state.error && (
          <span role="alert" className="text-sm text-destructive">
            {te(`teachers.${state.error}`)}
          </span>
        )}
      </div>
    </form>
  );
}
