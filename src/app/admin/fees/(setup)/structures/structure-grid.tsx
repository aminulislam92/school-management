"use client";

// The amounts grid of one session: a row per class (and, for classes with groups, a row per
// group under it), a column per fee type. Each box is a form field named by its cell key.
import { Fragment, useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import type { StructuresState } from "@/server/fees/fee-setup-actions";

type Named = { id: number; name: string };
type FeeType = Named & { frequency: string };
type Klass = Named & { hasGroups: boolean };

const key = (classId: number, groupId: number | null, feeTypeId: number) => `${classId}:${groupId ?? "all"}:${feeTypeId}`;

export function StructureGrid({
  action,
  classes,
  groups,
  feeTypes,
  amounts,
}: {
  action: (prev: StructuresState, formData: FormData) => Promise<StructuresState>;
  classes: Klass[];
  groups: Named[];
  feeTypes: FeeType[];
  amounts: Record<string, string>;
}) {
  const t = useTranslations("feeStructures");
  const tt = useTranslations("feeTypes");
  const [state, formAction, pending] = useActionState(action, {});
  const bad = new Set(state.badCells ?? []);
  // After a failed save React resets the form: put back what was typed.
  const value = (k: string) => (state.error ? state.values?.[k] : undefined) ?? amounts[k] ?? "";
  // Show "1500" rather than "1500.00" in the boxes.
  const short = (v: string) => v.replace(/\.00$/, "");

  const box = (classId: number, groupId: number | null, feeTypeId: number) => {
    const k = key(classId, groupId, feeTypeId);
    const inherited = groupId !== null ? amounts[key(classId, null, feeTypeId)] : undefined;
    return (
      <td key={k} className="p-1">
        <input
          key={`${state.at ?? 0}:${amounts[k] ?? ""}`}
          name={k}
          defaultValue={short(value(k))}
          inputMode="decimal"
          autoComplete="off"
          aria-label={k}
          aria-invalid={bad.has(k)}
          placeholder={inherited ? short(inherited) : "—"}
          className={cn(
            "h-8 w-24 rounded-md border border-input bg-transparent px-2 text-right text-sm tabular-nums outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
            bad.has(k) && "border-destructive ring-3 ring-destructive/20",
            groupId !== null && "h-7 text-xs text-foreground",
          )}
        />
      </td>
    );
  };

  return (
    <form action={formAction} className="space-y-3" id="structure-form">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="p-2 text-left font-medium">{t("class")}</th>
              {feeTypes.map((f) => (
                <th key={f.id} className="p-2 text-right font-medium">
                  {f.name}
                  <span className="block text-xs font-normal text-muted-foreground">{tt(`per.${f.frequency}`)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {classes.map((c) => (
              <Fragment key={c.id}>
                <tr className="border-b" data-class={c.id}>
                  <td className="p-2 font-medium whitespace-nowrap">
                    {c.name}
                    {c.hasGroups && <span className="ml-1 text-xs font-normal text-muted-foreground">({t("allGroups")})</span>}
                  </td>
                  {feeTypes.map((f) => box(c.id, null, f.id))}
                </tr>
                {c.hasGroups &&
                  groups.map((g) => (
                    <tr key={g.id} className="border-b bg-muted/20 text-muted-foreground" data-class={c.id} data-group={g.id}>
                      <td className="py-1 pr-2 pl-6 text-xs whitespace-nowrap">↳ {g.name}</td>
                      {feeTypes.map((f) => box(c.id, g.id, f.id))}
                    </tr>
                  ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t("gridHint")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </Button>
        {state.changed !== undefined && !state.error && (
          <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {state.changed ? t("saved", { n: state.changed }) : t("unchanged")}
          </span>
        )}
        {state.error && (
          <span role="alert" className="text-sm text-destructive">
            {t(`errors.${state.error}`, { n: bad.size })}
          </span>
        )}
      </div>
    </form>
  );
}
