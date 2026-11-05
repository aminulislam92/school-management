"use client";

// Making or editing an exam (US-7.1): session, name, type, dates, classes. Only the classes that
// fit the chosen session show (school classes for a school session, 11–12 for a college one).
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ExamFormState } from "@/server/exams/exam-actions";
import { EXAM_TYPES, type ExamValues } from "@/server/exams/exam-schema";

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:opacity-60";

type Session = { id: number; name: string; type: string; isCurrent: boolean };
type ClassOption = { id: number; name: string; type: string };

export function ExamForm({
  action, sessions, classes, initial, editing, lockedClassIds = [],
}: {
  action: (prev: ExamFormState, formData: FormData) => Promise<ExamFormState>;
  sessions: Session[];
  classes: ClassOption[];
  initial: ExamValues;
  editing: boolean;
  lockedClassIds?: number[]; // classes with marks: can't be taken out
}) {
  const t = useTranslations("exams");
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? initial;
  const err = state.errors ?? {};
  const msg = (f: string) => err[f] && <p className="text-xs text-destructive">{t(`errors.${err[f]}`)}</p>;

  return (
    <form action={formAction} className="space-y-4" noValidate id="exam-form">
      <Fields key={state.at ?? 0} v={v} err={err} msg={msg} sessions={sessions} classes={classes} editing={editing} lockedClassIds={lockedClassIds} />
      {msg("form")}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="exam-submit">
          <Save className="size-4" />
          {pending ? t("saving") : editing ? t("save") : t("create")}
        </Button>
        {state.saved && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}

function Fields({
  v, err, msg, sessions, classes, editing, lockedClassIds,
}: {
  v: ExamValues; err: Record<string, string>; msg: (f: string) => React.ReactNode; sessions: Session[]; classes: ClassOption[]; editing: boolean; lockedClassIds: number[];
}) {
  const t = useTranslations("exams");
  const [sessionId, setSessionId] = useState(v.sessionId);
  const type = sessions.find((s) => String(s.id) === sessionId)?.type;
  const shown = classes.filter((c) => c.type === type);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="x-session">{t("session")}</Label>
          {/* The session can't change once made (its classes and marks belong to it). */}
          {editing && <input type="hidden" name="sessionId" value={v.sessionId} />}
          <select id="x-session" name={editing ? undefined : "sessionId"} defaultValue={v.sessionId} disabled={editing} onChange={(e) => setSessionId(e.target.value)} aria-invalid={!!err.sessionId} className={selectClass}>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.type === "COLLEGE" ? ` (${t("college")})` : ""}
                {s.isCurrent ? ` — ${t("current")}` : ""}
              </option>
            ))}
          </select>
          {msg("sessionId")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="x-type">{t("type")}</Label>
          <select id="x-type" name="type" defaultValue={v.type} aria-invalid={!!err.type} className={selectClass}>
            {EXAM_TYPES.map((x) => (
              <option key={x} value={x}>
                {t(`types.${x}`)}
              </option>
            ))}
          </select>
          {msg("type")}
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="x-name">{t("name")}</Label>
        <Input id="x-name" name="name" maxLength={80} defaultValue={v.name} placeholder={t("nameHint")} aria-invalid={!!err.name} />
        {msg("name")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="x-start">{t("startDate")}</Label>
          <Input id="x-start" type="date" name="startDate" defaultValue={v.startDate} aria-invalid={!!err.startDate} />
          {msg("startDate")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="x-end">{t("endDate")}</Label>
          <Input id="x-end" type="date" name="endDate" defaultValue={v.endDate} aria-invalid={!!err.endDate} />
          {msg("endDate")}
        </div>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("classes")}</legend>
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noClasses")}</p>
        ) : (
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {shown.map((c) => {
              const locked = lockedClassIds.includes(c.id);
              return (
                <label key={`${sessionId}:${c.id}`} className="flex items-center gap-2 text-sm" title={locked ? t("hasMarks") : undefined}>
                  <input type="checkbox" name="classId" value={c.id} defaultChecked={v.classIds.includes(String(c.id))} className="size-4 accent-primary" />
                  {c.name}
                  {locked && <span className="text-xs text-muted-foreground">({t("hasMarksShort")})</span>}
                </label>
              );
            })}
          </div>
        )}
        {msg("classIds")}
      </fieldset>
    </div>
  );
}
