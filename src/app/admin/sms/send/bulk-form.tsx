"use client";

// The bulk-SMS form. Uncontrolled fields (React resets the form after an action; the returned
// `values` and key={state.at} bring them back). "Preview" asks the server for the real numbers;
// "Send" goes with that preview's token and credits, so nothing different from what was shown goes out.
import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Eye, Send, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { bulkSmsAction, type BulkState } from "@/server/sms/bulk-actions";
import { BODY_MAX, BULK_GROUPS, VARS_BY_GROUP, type BulkGroup } from "@/server/sms/bulk-schema";
import { smsParts } from "@/server/sms/parts";

const select = "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
type ClassChoice = { id: number; name: string; sections: { id: number; name: string }[] };

export function BulkSmsForm({ classes, dueTemplate, balanceText }: { classes: ClassChoice[]; dueTemplate: string | null; balanceText: string }) {
  const t = useTranslations("bulkSms");
  const [state, formAction, pending] = useActionState<BulkState, FormData>(bulkSmsAction, {});
  const v = state.values;
  const [group, setGroup] = useState<BulkGroup>((v?.group as BulkGroup) || "ALL");
  const [text, setText] = useState(v?.body ?? "");
  const body = useRef<HTMLTextAreaElement>(null);
  const p = smsParts(text);
  const err = (f: string) => {
    const e = state.errors?.[f];
    if (!e) return null;
    const i = e.indexOf(":");
    const [code, rest] = i < 0 ? [e, ""] : [e.slice(0, i), e.slice(i + 1)];
    return <p className="text-xs text-destructive" role="alert">{t(`errors.${code}`, { vars: rest ?? "" })}</p>;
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
    <form action={formAction} className="space-y-4" id="bulk-form">
      <Card>
        <CardContent className="space-y-4 pt-6" key={state.at ?? 0}>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("to")}</legend>
            <div className="flex flex-wrap gap-2">
              {BULK_GROUPS.map((g) => (
                <label key={g} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5">
                  <input type="radio" name="group" value={g} defaultChecked={group === g} onChange={() => setGroup(g)} className="size-4 accent-primary" />
                  {t(`groups.${g}`)}
                </label>
              ))}
            </div>
            {err("group")}
          </fieldset>

          {(group === "CLASS" || group === "DUES") && (
            <div className="space-y-1.5">
              <Label htmlFor="classId">{t("class")}</Label>
              <select id="classId" name="classId" defaultValue={v?.classId ?? ""} className={select} aria-invalid={!!state.errors?.classId}>
                <option value="">{group === "DUES" ? t("allClasses") : t("pick")}</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {err("classId")}
            </div>
          )}
          {group === "SECTION" && (
            <div className="space-y-1.5">
              <Label htmlFor="sectionId">{t("section")}</Label>
              <select id="sectionId" name="sectionId" defaultValue={v?.sectionId ?? ""} className={select} aria-invalid={!!state.errors?.sectionId}>
                <option value="">{t("pick")}</option>
                {classes.map((c) => (
                  <optgroup key={c.id} label={c.name}>
                    {c.sections.map((s) => <option key={s.id} value={s.id}>{c.name} — {s.name}</option>)}
                  </optgroup>
                ))}
              </select>
              {err("sectionId")}
            </div>
          )}
          {group === "DUES" && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="withLeft" defaultChecked={v?.withLeft === "on"} className="size-4 accent-primary" />
              {t("withLeft")}
            </label>
          )}
          <p className="text-xs text-muted-foreground">{t(`groupHints.${group}`)}</p>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <Label htmlFor="body">{t("message")}</Label>
              {group === "DUES" && dueTemplate && (
                <button type="button" className="text-xs underline" id="use-template" onClick={() => { if (body.current) { body.current.value = dueTemplate; setText(dueTemplate); } }}>
                  {t("useDueTemplate")}
                </button>
              )}
            </div>
            <Textarea ref={body} id="body" name="body" rows={4} maxLength={BODY_MAX} defaultValue={v?.body ?? ""} onChange={(e) => setText(e.target.value)} aria-invalid={!!state.errors?.body} />
            <div className="flex flex-wrap gap-1.5" id="vars">
              {VARS_BY_GROUP[group].map((x) => (
                <button key={x} type="button" className="rounded-full border px-2 py-0.5 font-mono text-xs hover:bg-muted" onClick={() => put(`{${x}}`)} title={t(`vars.${x}`)}>
                  {`{${x}}`}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground" id="parts">{t("partsLive", { chars: [...text].length, parts: p.parts, unicode: p.encoding === "UCS2" ? "yes" : "no" })}</p>
            {err("body")}
          </div>
          {err("form")}
          <Button type="submit" name="intent" value="preview" variant="outline" disabled={pending} id="preview-btn">
            <Eye className="size-4" />
            {pending ? t("working") : t("preview")}
          </Button>
        </CardContent>
      </Card>

      {state.sent && (
        <p role="status" id="bulk-sent" className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-600/30 bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="size-4" />
          {t("sent", { n: state.sent.queued, credits: state.sent.credits, balance: state.sent.balance })}
        </p>
      )}
      {state.sendError && (
        <p role="alert" id="bulk-error" className="flex items-center gap-2 rounded-md border border-destructive/40 p-3 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {t(`sendErrors.${state.sendError.error}`, { needed: state.sendError.needed ?? 0, balance: state.sendError.balance ?? 0 })}
        </p>
      )}

      {pv && !state.sent && (
        <Card id="bulk-preview">
          <CardContent className="space-y-3 pt-6 text-sm">
            {state.changed && <p role="alert" className="text-amber-700 dark:text-amber-400">{t("changed")}</p>}
            <p className="font-medium" id="preview-line">{t("previewLine", { messages: pv.messages, parts: pv.parts, credits: pv.credits })}</p>
            <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
              <li>{t("people", { n: pv.people })}</li>
              {pv.noPhone > 0 && <li className="text-amber-700 dark:text-amber-400">{t("noPhone", { n: pv.noPhone })}</li>}
              {pv.badPhone > 0 && <li className="text-amber-700 dark:text-amber-400">{t("badPhone", { n: pv.badPhone })}</li>}
              {pv.duplicates > 0 && <li>{t("duplicates", { n: pv.duplicates })}</li>}
              {pv.already > 0 && <li>{t("already", { n: pv.already })}</li>}
              {!short && <li>{t("balanceAfter", { balance: balanceText, after: pv.balance - pv.credits })}</li>}
              <li>{t("route")}</li>
            </ul>
            {pv.samples.length > 0 && (
              <div className="space-y-1.5" id="samples">
                <p className="font-medium">{t("samples")}</p>
                {pv.samples.map((s, i) => <p key={i} className="whitespace-pre-wrap rounded-md bg-muted/50 p-2">{s}</p>)}
              </div>
            )}
            <input type="hidden" name="token" value={pv.token} />
            <input type="hidden" name="expect" value={pv.credits} />
            <input type="hidden" name="sig" value={JSON.stringify(state.values ?? {})} />
            {short ? (
              <p role="alert" className="text-destructive" id="short">{t("short", { needed: pv.credits, balance: pv.balance })}</p>
            ) : pv.messages > 0 ? (
              <Button type="submit" name="intent" value="send" disabled={pending} id="send-btn">
                <Send className="size-4" />
                {t("send", { n: pv.messages })}
              </Button>
            ) : (
              <p className="text-muted-foreground" id="none">{t("none")}</p>
            )}
          </CardContent>
        </Card>
      )}
    </form>
  );
}
