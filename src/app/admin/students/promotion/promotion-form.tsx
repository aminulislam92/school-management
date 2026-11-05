"use client";

// The promotion preview as a form (ADMIN, US-3.6): one row per student with what happens
// (promote / stay in the class / graduate), the new section, group (classes 9–12) and roll —
// all proposed by the server, all changeable. Nothing changes until "Run the promotion".
// Selects are uncontrolled (defaultValue + onChange): React resets a form after an action.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { GraduationCap } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import type { PromotionState } from "@/server/students/promotion-actions";

type Action = "PROMOTE" | "DETAIN" | "GRADUATE";
type Section = { id: number; name: string; groupId: number | null };
type Named = { id: number; nameBn: string; nameEn: string };
export type PromotionRow = {
  enrollmentId: number; studentCode: string; nameBn: string; nameEn: string; oldSection: string; oldRoll: number; groupId: number | null;
  result: { passed: boolean; gpa: number; letter: string; merit: number | null } | null;
  action: Action; sectionId: number | null; roll: number | null;
};

const select = "h-8 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function PromotionForm(props: {
  action: (prev: PromotionState, formData: FormData) => Promise<PromotionState>;
  rows: PromotionRow[]; actions: Action[];
  nextSections: Section[]; ownSections: Section[]; groups: Named[];
  nextHasGroups: boolean; ownHasGroups: boolean; bn: boolean;
}) {
  const t = useTranslations("promotion");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(props.action, {});
  const v = state.values ?? {};
  const [chosen, setChosen] = useState<Record<number, Action>>({});
  const actionOf = (r: PromotionRow) => chosen[r.enrollmentId] ?? (v[`a:${r.enrollmentId}`] as Action | undefined) ?? r.action;
  const name = (x: { nameBn: string; nameEn: string }) => (props.bn && x.nameBn ? x.nameBn : x.nameEn);
  const counts = props.rows.reduce((c, r) => ({ ...c, [actionOf(r)]: (c[actionOf(r)] ?? 0) + 1 }), {} as Record<Action, number>);

  return (
    <form action={formAction} className="space-y-4" id="promotion-form">
      <input type="hidden" name="ids" value={props.rows.map((r) => r.enrollmentId).join(",")} />
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[46rem] text-sm">
          <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
            <tr className="text-left">
              <th className="px-3 py-2 font-medium">{t("student")}</th>
              <th className="px-3 py-2 font-medium">{t("result")}</th>
              <th className="px-3 py-2 font-medium">{t("what")}</th>
              <th className="px-3 py-2 font-medium">{t("section")}</th>
              {(props.nextHasGroups || props.ownHasGroups) && <th className="px-3 py-2 font-medium">{t("group")}</th>}
              <th className="px-3 py-2 font-medium">{t("roll")}</th>
            </tr>
          </thead>
          <tbody>
            {props.rows.map((r) => {
              const id = r.enrollmentId;
              const a = actionOf(r);
              const changed = a !== r.action;
              const sections = a === "PROMOTE" ? props.nextSections : props.ownSections;
              const hasGroups = a === "PROMOTE" ? props.nextHasGroups : props.ownHasGroups;
              const defaultSection = v[`s:${id}`] ?? String((changed ? sections.find((s) => s.name === r.oldSection) ?? sections[0] : sections.find((s) => s.id === r.sectionId))?.id ?? "");
              const err = state.rows?.[id];
              return (
                <tr key={id} className={cn("border-b last:border-b-0", err && "bg-destructive/5")} data-row={r.studentCode}>
                  <td className="px-3 py-1.5">
                    <div className="font-medium">{name(r)}</div>
                    <div className="text-xs text-muted-foreground">
                      {r.oldSection} · {t("rollN", { n: r.oldRoll })} · <span className="font-mono">{r.studentCode}</span>
                    </div>
                    {err && <div role="alert" className="text-xs text-destructive">{t(`rowErrors.${err.split(":")[0]}`, { n: Number(err.split(":")[1] ?? 0) })}</div>}
                  </td>
                  <td className="px-3 py-1.5 text-xs">
                    {r.result ? (
                      <span className={r.result.passed ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                        {format.number(r.result.gpa, { minimumFractionDigits: 2 })} {r.result.letter}
                        {r.result.merit && ` · ${t("meritN", { n: r.result.merit })}`}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{t("noResult")}</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <select key={`a:${id}:${state.at ?? 0}`} name={`a:${id}`} defaultValue={a} onChange={(e) => setChosen((c) => ({ ...c, [id]: e.target.value as Action }))} className={select} aria-label={t("what")}>
                      {props.actions.map((x) => (
                        <option key={x} value={x}>{t(`actions.${x}`)}</option>
                      ))}
                    </select>
                  </td>
                  {a === "GRADUATE" ? (
                    <td colSpan={(props.nextHasGroups || props.ownHasGroups) ? 3 : 2} className="px-3 py-1.5 text-xs text-muted-foreground">
                      <GraduationCap className="mr-1 inline size-3.5" />
                      {t("graduateNote")}
                    </td>
                  ) : (
                    <>
                      <td className="px-3 py-1.5">
                        <select key={`s:${id}:${a}:${state.at ?? 0}`} name={`s:${id}`} defaultValue={defaultSection} className={select} aria-label={t("section")} aria-invalid={err === "section" || undefined}>
                          {sections.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </td>
                      {(props.nextHasGroups || props.ownHasGroups) && (
                        <td className="px-3 py-1.5">
                          {hasGroups ? (
                            <select key={`g:${id}:${a}:${state.at ?? 0}`} name={`g:${id}`} defaultValue={v[`g:${id}`] ?? String(r.groupId ?? "")} className={select} aria-label={t("group")} aria-invalid={err?.startsWith("group") || undefined}>
                              <option value="">{t("bySection")}</option>
                              {props.groups.map((g) => (
                                <option key={g.id} value={g.id}>{name(g)}</option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                      )}
                      <td className="px-3 py-1.5">
                        <input
                          key={`r:${id}:${a}:${state.at ?? 0}`}
                          name={`r:${id}`}
                          inputMode="numeric"
                          defaultValue={v[`r:${id}`] ?? (changed ? "" : String(r.roll ?? ""))}
                          placeholder={changed ? t("typeRoll") : undefined}
                          className={cn(select, "w-20 tabular-nums")}
                          aria-label={t("roll")}
                          aria-invalid={["roll", "rollTwice", "rollTaken"].includes(err ?? "") || undefined}
                        />
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-sm" id="promotion-counts">{t("counts", { promote: counts.PROMOTE ?? 0, detain: counts.DETAIN ?? 0, graduate: counts.GRADUATE ?? 0 })}</p>
      <label className="flex items-start gap-2 rounded-md border border-amber-500/50 p-3 text-sm">
        <input type="checkbox" name="sure" value="1" className="mt-0.5 size-4 accent-primary" id="promotion-sure" />
        <span>{t("sure")}</span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="promotion-submit">
          <GraduationCap className="size-4" />
          {pending ? t("running") : t("run")}
        </Button>
        {state.error && (
          <span role="alert" id="promotion-error" className="text-sm text-destructive">
            {t(`errors.${state.error}`, { n: Object.keys(state.rows ?? {}).length })}
          </span>
        )}
      </div>
    </form>
  );
}
