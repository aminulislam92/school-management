"use client";

// One grade scale (US-7.3): name, level, default for its level, comment-only, and the bands.
// Each row asks only where the band starts (percent); where it ends is worked out and shown
// (just below the band above, the top one at 100), so bands can't leave a gap. The bottom row is
// the fail band. Rows can be added and removed; the inputs stay uncontrolled (defaultValue), the
// component only tracks the starting percents to show the ranges.
import { useActionState, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toEnglishDigits } from "@/lib/bangla";
import type { ScaleFormState } from "@/server/results/scale-actions";
import { MAX_BANDS, SCALE_LEVELS } from "@/server/results/scale-schema";

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export type ScaleFormInitial = {
  name: string; level: string; isDefault: boolean; commentOnly: boolean;
  /** `id` = the row's number in the field names (letter:<id> …); a refused save keeps them. */
  bands: { id?: number; letter: string; minPercent: number | string; point: number | string }[];
};

/** The submitted values back as an initial (after a refused save), rows in their order. */
function fromValues(v: Record<string, string>): ScaleFormInitial {
  const ids = [...new Set(Object.keys(v).map((k) => /^letter:(\d+)$/.exec(k)?.[1]).filter((x): x is string => !!x))].sort((a, b) => Number(a) - Number(b));
  return {
    name: v.name ?? "", level: v.level ?? "", isDefault: v.isDefault === "on", commentOnly: v.commentOnly === "on",
    bands: ids.map((i) => ({ id: Number(i), letter: v[`letter:${i}`] ?? "", minPercent: v[`min:${i}`] ?? "", point: v[`point:${i}`] ?? "" })),
  };
}

export function ScaleForm({ action, initial }: { action: (prev: ScaleFormState, formData: FormData) => Promise<ScaleFormState>; initial: ScaleFormInitial }) {
  const t = useTranslations("gradeScales");
  const [state, formAction, pending] = useActionState(action, {});
  const start = state.values ? fromValues(state.values) : initial;
  return (
    <form action={formAction} noValidate className="space-y-5" id="scale-form">
      <Fields key={state.at ?? 0} initial={start} errors={state.errors ?? {}} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} id="scale-submit">
          <Save className="size-4" />
          {pending ? t("saving") : t("save")}
        </Button>
        {state.errors?.form && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.errors.form}`)}</p>}
        {state.errors && !state.errors.form && <p role="alert" className="text-sm text-destructive">{t("fixErrors")}</p>}
      </div>
    </form>
  );
}

function Fields({ initial, errors }: { initial: ScaleFormInitial; errors: Record<string, string> }) {
  const t = useTranslations("gradeScales");
  const format = useFormatter();
  const [commentOnly, setCommentOnly] = useState(initial.commentOnly);
  const band = new Map(initial.bands.map((b, i) => [b.id ?? i, b]));
  const [rows, setRows] = useState(() => [...band].map(([id, b]) => ({ id, min: String(b.minPercent) })));
  const [nextId, setNextId] = useState(() => Math.max(-1, ...band.keys()) + 1);
  const msg = (name: string) => errors[name] && <p className="text-xs text-destructive">{t(`errors.${errors[name]}`)}</p>;

  // ranges from the typed starting percents (rows sorted by them, like the server does)
  const mins = rows
    .map((r) => ({ id: r.id, text: toEnglishDigits(r.min).trim() }))
    .filter((r) => /^\d{1,3}(\.\d{1,2})?$/.test(r.text) && Number(r.text) <= 100)
    .map((r) => ({ id: r.id, min: Number(r.text) }));
  const sorted = [...mins].sort((a, b) => b.min - a.min);
  const range = (id: number) => {
    const i = sorted.findIndex((r) => r.id === id);
    if (i < 0) return "—";
    const max = i === 0 ? 100 : (Math.round(sorted[i - 1].min * 100) - 1) / 100;
    return `${format.number(sorted[i].min)}–${format.number(max)}`;
  };
  const lowest = sorted.at(-1)?.id;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="scale-name">{t("name")}</Label>
          <Input id="scale-name" name="name" defaultValue={initial.name} maxLength={60} aria-invalid={!!errors.name} placeholder={t("namePlaceholder")} />
          {msg("name")}
        </div>
        <div className="space-y-1">
          <Label htmlFor="scale-level">{t("level")}</Label>
          <select id="scale-level" name="level" defaultValue={initial.level} className={selectClass} aria-invalid={!!errors.level}>
            <option value="">{t("allLevels")}</option>
            {SCALE_LEVELS.map((l) => (
              <option key={l} value={l}>{t(`levels.${l}`)}</option>
            ))}
          </select>
          {msg("level")}
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="isDefault" defaultChecked={initial.isDefault} className="mt-0.5 size-4 accent-primary" id="scale-default" />
        <span>
          <span className="font-medium">{t("isDefault")}</span>
          <span className="block text-xs text-muted-foreground">{t("isDefaultHint")}</span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="commentOnly" defaultChecked={initial.commentOnly} onChange={(e) => setCommentOnly(e.target.checked)} className="mt-0.5 size-4 accent-primary" id="scale-comment-only" />
        <span>
          <span className="font-medium">{t("commentOnly")}</span>
          <span className="block text-xs text-muted-foreground">{t("commentOnlyHint")}</span>
        </span>
      </label>

      {!commentOnly && (
        <fieldset className="space-y-2" id="scale-bands">
          <legend className="text-sm font-medium">{t("bands")}</legend>
          <p className="text-xs text-muted-foreground">{t("bandsHint")}</p>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("letter")}</th>
                  <th className="px-3 py-2 font-medium">{t("from")}</th>
                  <th className="px-3 py-2 font-medium">{t("range")}</th>
                  <th className="px-3 py-2 font-medium">{t("point")}</th>
                  <th className="px-3 py-2"><span className="sr-only">{t("remove")}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const b = band.get(r.id);
                  return (
                    <tr key={r.id} className="border-t align-top" data-band-row={r.id}>
                      <td className="px-3 py-2">
                        <Input name={`letter:${r.id}`} defaultValue={b?.letter ?? ""} maxLength={3} className="w-20" aria-label={t("letter")} aria-invalid={!!errors[`letter:${r.id}`]} />
                        {msg(`letter:${r.id}`)}
                      </td>
                      <td className="px-3 py-2">
                        <Input name={`min:${r.id}`} defaultValue={b ? String(b.minPercent) : ""} inputMode="decimal" className="w-24" aria-label={t("from")} aria-invalid={!!errors[`min:${r.id}`]}
                          onChange={(e) => setRows((x) => x.map((y) => (y.id === r.id ? { ...y, min: e.target.value } : y)))} />
                        {msg(`min:${r.id}`)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                        {range(r.id)}
                        {r.id === lowest && <span className="ml-2 rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">{t("failBand")}</span>}
                      </td>
                      <td className="px-3 py-2">
                        <Input name={`point:${r.id}`} defaultValue={b ? String(b.point) : ""} inputMode="decimal" className="w-20" aria-label={t("point")} aria-invalid={!!errors[`point:${r.id}`]} />
                        {msg(`point:${r.id}`)}
                      </td>
                      <td className="px-3 py-2">
                        <Button type="button" variant="ghost" size="sm" aria-label={t("remove")} onClick={() => setRows((x) => x.filter((y) => y.id !== r.id))}>
                          <Trash2 className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {msg("bands")}
          {rows.length < MAX_BANDS && (
            <Button type="button" variant="outline" size="sm" id="scale-add-row" onClick={() => { setRows((x) => [...x, { id: nextId, min: "" }]); setNextId((n) => n + 1); }}>
              <Plus className="size-4" />
              {t("addRow")}
            </Button>
          )}
        </fieldset>
      )}
    </div>
  );
}
