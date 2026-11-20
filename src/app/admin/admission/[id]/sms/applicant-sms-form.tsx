"use client";

// SMS to the applicants of a circular (T10.6): a group by where they stand, all classes or one,
// own words or the group's template, the variables to insert; preview, then send. Uncontrolled
// fields (React resets the form after an action; `values` and key={state.at} bring them back).
import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Eye, Send, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { APPLICANT_GROUPS, APPLICANT_VARS, type ApplicantGroup } from "@/server/admission/applicant-sms-schema";
import type { BulkState } from "@/server/sms/bulk-actions";
import { BODY_MAX } from "@/server/sms/bulk-schema";
import { smsParts } from "@/server/sms/parts";

const select = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function ApplicantSmsForm({ action, seats, counts, balanceText }: {
  action: (prev: BulkState, f: FormData) => Promise<BulkState>;
  seats: { id: number; name: string }[];
  counts: Record<ApplicantGroup, number>;
  balanceText: string;
}) {
  const t = useTranslations("applicantSms");
  const tb = useTranslations("bulkSms");
  const [state, formAction, pending] = useActionState<BulkState, FormData>(action, {});
  const v = state.values;
  const [group, setGroup] = useState<ApplicantGroup>((v?.group as ApplicantGroup) || "FEE_DUE");
  const [text, setText] = useState(v?.body ?? "");
  const body = useRef<HTMLTextAreaElement>(null);
  const p = smsParts(text);
  const err = (f: string) => {
    const e = state.errors?.[f];
    if (!e) return null;
    const i = e.indexOf(":");
    const [code, rest] = i < 0 ? [e, ""] : [e.slice(0, i), e.slice(i + 1)];
    return <p className="text-xs text-destructive" role="alert">{tb(`errors.${code}`, { vars: rest ?? "" })}</p>;
  };
  const setBody = (s: string) => {
    if (body.current) body.current.value = s;
    setText(s);
  };
  const put = (s: string) => {
    const el = body.current;
    if (!el) return;
    const at = el.selectionStart ?? el.value.length;
    el.value = el.value.slice(0, at) + s + el.value.slice(el.selectionEnd ?? at);
    el.focus();
    el.selectionStart = el.selectionEnd = at + s.length;
    setText(el.value);
  };
  const pv = state.preview;
  const short = pv ? pv.credits > pv.balance : false;

  return (
    <form action={formAction} className="space-y-4" id="applicant-sms-form">
      <Card>
        <CardContent className="space-y-4 pt-6" key={state.at ?? 0}>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{tb("to")}</legend>
            <div className="flex flex-wrap gap-2">
              {APPLICANT_GROUPS.map((g) => (
                <label key={g} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5" data-group={g}>
                  <input type="radio" name="group" value={g} defaultChecked={group === g} onChange={() => setGroup(g)} className="size-4 accent-primary" />
                  {t(`groups.${g}`)} <span className="text-xs text-muted-foreground tabular-nums">({counts[g]})</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t(`groupHints.${group}`)}</p>
            {err("group")}
          </fieldset>

          {seats.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="seatId">{t("class")}</Label>
              <select id="seatId" name="seatId" defaultValue={v?.seatId ?? ""} className={select}>
                <option value="">{t("allClasses")}</option>
                {seats.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <Label htmlFor="body">{tb("message")}</Label>
              <button type="button" className="text-xs underline" id="use-template" onClick={() => setBody(t.raw(`templates.${group}`) as string)}>
                {t("useTemplate")}
              </button>
            </div>
            <Textarea ref={body} id="body" name="body" rows={4} maxLength={BODY_MAX} defaultValue={v?.body ?? ""} onChange={(e) => setText(e.target.value)} aria-invalid={!!state.errors?.body} />
            <div className="flex flex-wrap gap-1.5" id="vars">
              {APPLICANT_VARS[group].map((x) => (
                <button key={x} type="button" className="rounded-full border px-2 py-0.5 font-mono text-xs hover:bg-muted" onClick={() => put(`{${x}}`)} title={t(`vars.${x}`)}>
                  {`{${x}}`}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground" id="parts">{tb("partsLive", { chars: [...text].length, parts: p.parts, unicode: p.encoding === "UCS2" ? "yes" : "no" })}</p>
            {err("body")}
          </div>
          {err("form")}
          <Button type="submit" name="intent" value="preview" variant="outline" disabled={pending} id="preview-btn">
            <Eye className="size-4" />
            {pending ? tb("working") : tb("preview")}
          </Button>
        </CardContent>
      </Card>

      {state.sent && (
        <p role="status" id="sms-sent" className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-600/30 bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="size-4" />
          {tb("sent", { n: state.sent.queued, credits: state.sent.credits, balance: state.sent.balance })}
        </p>
      )}
      {state.sendError && (
        <p role="alert" id="sms-error" className="flex items-center gap-2 rounded-md border border-destructive/40 p-3 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {tb(`sendErrors.${state.sendError.error}`, { needed: state.sendError.needed ?? 0, balance: state.sendError.balance ?? 0 })}
        </p>
      )}

      {pv && !state.sent && (
        <Card id="sms-preview">
          <CardContent className="space-y-3 pt-6 text-sm">
            {state.changed && <p role="alert" className="text-amber-700 dark:text-amber-400">{tb("changed")}</p>}
            <p className="font-medium" id="preview-line">{tb("previewLine", { messages: pv.messages, parts: pv.parts, credits: pv.credits })}</p>
            <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
              <li>{t("people", { n: pv.people })}</li>
              {pv.badPhone > 0 && <li className="text-amber-700 dark:text-amber-400">{tb("badPhone", { n: pv.badPhone })}</li>}
              {pv.duplicates > 0 && <li>{tb("duplicates", { n: pv.duplicates })}</li>}
              {pv.already > 0 && <li>{tb("already", { n: pv.already })}</li>}
              {!short && <li>{tb("balanceAfter", { balance: balanceText, after: pv.balance - pv.credits })}</li>}
              <li>{tb("route")}</li>
            </ul>
            {pv.samples.length > 0 && (
              <div className="space-y-1.5" id="samples">
                <p className="font-medium">{tb("samples")}</p>
                {pv.samples.map((s, i) => <p key={i} className="whitespace-pre-wrap rounded-md bg-muted/50 p-2">{s}</p>)}
              </div>
            )}
            <input type="hidden" name="token" value={pv.token} />
            <input type="hidden" name="expect" value={pv.credits} />
            <input type="hidden" name="sig" value={JSON.stringify(state.values ?? {})} />
            {short ? (
              <p role="alert" className="text-destructive" id="short">{tb("short", { needed: pv.credits, balance: pv.balance })}</p>
            ) : pv.messages > 0 ? (
              <Button type="submit" name="intent" value="send" disabled={pending} id="send-btn">
                <Send className="size-4" />
                {tb("send", { n: pv.messages })}
              </Button>
            ) : (
              <p className="text-muted-foreground" id="none">{tb("none")}</p>
            )}
          </CardContent>
        </Card>
      )}
    </form>
  );
}
