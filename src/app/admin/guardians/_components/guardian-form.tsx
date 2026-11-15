"use client";

// One form for a guardian:
//  mode "edit": change the person (name, phone, NID, occupation) — for all their children.
//  mode "link": add a guardian to a student — "Search" finds someone already in the school by phone.
import { useActionState, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GuardianFormState } from "@/server/guardians/guardian-actions";
import { lookupGuardianAction, type GuardianLookup } from "@/server/students/admission-actions";
import { RELATIONS } from "@/server/students/admission-schema";

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

type Props = {
  mode: "edit" | "link";
  action: (prev: GuardianFormState, formData: FormData) => Promise<GuardianFormState>;
  initial?: Record<string, string>;
  studentId?: number;
};

export function GuardianForm({ mode, action, initial = {}, studentId }: Props) {
  const t = useTranslations("guardianForm");
  const ta = useTranslations("admissionForm");
  const [state, formAction, pending] = useActionState(action, {});
  // After adding someone, start empty again; after an error, keep what was typed.
  const values = state.values ?? (state.saved === "linked" ? {} : initial);
  const errors = state.errors ?? {};
  const phoneRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // A lookup belongs to one version of the form; after a save the form is new and the note goes away.
  const [lookedUp, setLookedUp] = useState<{ at: number; r: GuardianLookup } | null>(null);
  const found = lookedUp?.at === (state.at ?? 0) ? lookedUp.r : null;
  const [looking, startLookup] = useTransition();
  // the relation picked in this version of the form (after a save the form starts again)
  const [picked, setPicked] = useState<{ at: number; v: string } | null>(null);
  const relation = picked?.at === (state.at ?? 0) ? picked.v : values.relation || "OTHER";

  const lookup = () =>
    startLookup(async () => {
      const r = await lookupGuardianAction(phoneRef.current?.value ?? "");
      setLookedUp({ at: state.at ?? 0, r });
      if (r.found && nameRef.current) nameRef.current.value = r.name;
    });

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {studentId && <input type="hidden" name="studentId" value={studentId} />}
      <div key={state.at ?? 0} className="grid gap-4 sm:grid-cols-2">
        {mode === "link" && (
          <div className="space-y-2">
            <Label htmlFor="g-relation">{ta("relation")}</Label>
            <select id="g-relation" name="relation" defaultValue={values.relation || "OTHER"} onChange={(e) => setPicked({ at: state.at ?? 0, v: e.target.value })} className={selectClass} aria-invalid={!!errors.relation}>
              {RELATIONS.map((r) => (
                <option key={r} value={r}>
                  {ta(`relations.${r}`)}
                </option>
              ))}
            </select>
            <Error errors={errors} name="relation" />
            {relation === "OTHER" && (
              <>
                <Input id="g-relation-label" name="relationLabel" defaultValue={values.relationLabel} placeholder={ta("relationLabelHint")} aria-label={ta("relationLabel")} maxLength={40} aria-invalid={!!errors.relationLabel} />
                <Error errors={errors} name="relationLabel" />
              </>
            )}
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="g-phone">{ta("phone")}</Label>
          <div className="flex gap-2">
            <Input ref={phoneRef} id="g-phone" name="phone" inputMode="tel" placeholder="01XXXXXXXXX" defaultValue={values.phone} aria-invalid={!!errors.phone} />
            {mode === "link" && (
              <Button type="button" variant="outline" size="icon" onClick={lookup} disabled={looking} aria-label={ta("lookup")} title={ta("lookup")}>
                <Search className="size-4" />
              </Button>
            )}
          </div>
          <Error errors={errors} name="phone" />
          {found && (
            <p id="g-found" className="text-xs text-muted-foreground">
              {found.found
                ? t("found", { name: found.name, children: found.children.map((c) => `${c.nameBn} (${c.studentCode})`).join(", ") || "—" })
                : found.badPhone
                  ? t("badPhone")
                  : t("notFound")}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="g-name">{ta("guardianName")}</Label>
          <Input ref={nameRef} id="g-name" name="name" defaultValue={values.name} aria-invalid={!!errors.name} />
          <Error errors={errors} name="name" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="g-nid">{ta("nid")}</Label>
          <Input id="g-nid" name="nid" inputMode="numeric" defaultValue={values.nid} aria-invalid={!!errors.nid} />
          <Error errors={errors} name="nid" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="g-occupation">{ta("occupation")}</Label>
          <Input id="g-occupation" name="occupation" defaultValue={values.occupation} aria-invalid={!!errors.occupation} />
          <Error errors={errors} name="occupation" />
        </div>
      </div>
      {mode === "edit" && <p className="text-xs text-muted-foreground">{t("editHint")}</p>}
      <Error errors={errors} name="form" />
      {state.saved && (
        <p id="g-saved" role="status" className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t(state.saved)}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? ta("saving") : mode === "edit" ? t("save") : t("add")}
      </Button>
    </form>
  );
}

function Error({ errors, name }: { errors: Record<string, string>; name: string }) {
  const t = useTranslations("guardianErrors");
  const code = errors[name];
  if (!code) return null;
  const [key, arg] = code.split(":");
  return (
    <p id={`g-${name}-error`} role="alert" className="text-sm text-destructive">
      {t(key, { name: arg ?? "" })}
    </p>
  );
}
