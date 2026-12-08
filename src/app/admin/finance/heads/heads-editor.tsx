"use client";

// The heads on /admin/finance/heads (T21.1): per kind, a row per head (Bangla and English name,
// how many entries use it, on/off, up/down) and an "add" row. Names are saved one row at a time.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { moveHeadAction, saveHeadAction, toggleHeadAction, type HeadFormState } from "@/server/finance/heads-actions";

export type HeadItem = { id: number; nameBn: string; nameEn: string; isActive: boolean; uses: number };

export function HeadsEditor({ kind, rows, max }: { kind: "INCOME" | "EXPENSE"; rows: HeadItem[]; max: number }) {
  const t = useTranslations("financeHeads");
  return (
    <Card id={`heads-${kind.toLowerCase()}`}>
      <CardHeader>
        <CardTitle className="text-base">{t(`kinds.${kind}`)}</CardTitle>
        <p className="text-sm text-muted-foreground">{t(`kindHints.${kind}`)}</p>
      </CardHeader>
      <CardContent className="space-y-2">
        <ol className="divide-y rounded-md border">
          {rows.map((r, i) => <li key={r.id}><HeadRow r={r} first={i === 0} last={i === rows.length - 1} /></li>)}
        </ol>
        {rows.length < max ? <AddHead kind={kind} /> : <p className="text-sm text-muted-foreground">{t("full", { max })}</p>}
      </CardContent>
    </Card>
  );
}

function HeadRow({ r, first, last }: { r: HeadItem; first: boolean; last: boolean }) {
  const t = useTranslations("financeHeads");
  const [state, action, pending] = useActionState(saveHeadAction, { at: 0 } as HeadFormState);
  const v = state.values ?? r;
  const formId = `head-form-${r.id}`;
  return (
    <div className={`flex flex-wrap items-start gap-2 p-2 ${r.isActive ? "" : "bg-muted/40"}`} data-head={r.id} data-active={r.isActive ? "1" : "0"}>
      <form id={formId} action={action} key={state.at} className="flex min-w-0 flex-1 flex-wrap gap-2">
        <input type="hidden" name="id" value={r.id} />
        <div className="min-w-40 flex-1">
          <Input name="nameBn" defaultValue={v.nameBn} maxLength={60} aria-label={t("nameBn")} aria-invalid={!!state.errors?.nameBn} className={r.isActive ? "" : "text-muted-foreground"} />
          {state.errors?.nameBn && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors.nameBn}`)}</p>}
        </div>
        <div className="min-w-32 flex-1">
          <Input name="nameEn" defaultValue={v.nameEn} maxLength={60} aria-label={t("nameEn")} placeholder={t("nameEnPh")} />
        </div>
      </form>
      <div className="flex items-center gap-1">
        {r.uses > 0 && <Badge variant="outline" className="tabular-nums" title={t("usesHint")}>{t("uses", { n: r.uses })}</Badge>}
        {!r.isActive && <Badge variant="secondary">{t("off")}</Badge>}
        <Button type="submit" form={formId} size="sm" variant="outline" disabled={pending}>{state.saved && !pending ? t("saved") : t("save")}</Button>
        <form action={toggleHeadAction}>
          <input type="hidden" name="id" value={r.id} />
          <input type="hidden" name="on" value={r.isActive ? "0" : "1"} />
          <Button type="submit" size="sm" variant="ghost">{r.isActive ? t("turnOff") : t("turnOn")}</Button>
        </form>
        <form action={moveHeadAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="step" value="up" />
          <Button type="submit" variant="ghost" size="icon-sm" disabled={first} aria-label={t("up")} title={t("up")}><ArrowUp className="size-4" /></Button></form>
        <form action={moveHeadAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="step" value="down" />
          <Button type="submit" variant="ghost" size="icon-sm" disabled={last} aria-label={t("down")} title={t("down")}><ArrowDown className="size-4" /></Button></form>
      </div>
    </div>
  );
}

function AddHead({ kind }: { kind: "INCOME" | "EXPENSE" }) {
  const t = useTranslations("financeHeads");
  const [state, action, pending] = useActionState(saveHeadAction, { at: 0 } as HeadFormState);
  const v = state.saved ? { nameBn: "", nameEn: "" } : (state.values ?? { nameBn: "", nameEn: "" });
  return (
    <form action={action} key={state.at} className="flex flex-wrap items-start gap-2 pt-2" id={`head-add-${kind.toLowerCase()}`}>
      <input type="hidden" name="kind" value={kind} />
      <div className="min-w-40 flex-1">
        <Input name="nameBn" defaultValue={v.nameBn} maxLength={60} placeholder={t("newPh")} aria-label={t("nameBn")} aria-invalid={!!state.errors?.nameBn} />
        {state.errors?.nameBn && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors.nameBn}`)}</p>}
        {state.errors?.form && <p className="text-xs text-destructive" role="alert">{t(`errors.${state.errors.form}`)}</p>}
      </div>
      <div className="min-w-32 flex-1"><Input name="nameEn" defaultValue={v.nameEn} maxLength={60} placeholder={t("nameEnPh")} aria-label={t("nameEn")} /></div>
      <Button type="submit" size="sm" disabled={pending}><Plus className="size-4" />{t("add")}</Button>
    </form>
  );
}
