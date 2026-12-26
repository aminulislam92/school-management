"use client";

// The Google service account (T19.4): paste its JSON key file (or pick the file), the property,
// save; then "test the connection". A saved key is never shown again — only the account's email.
import { useActionState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, FileJson, PlugZap, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GoogleSaveState, GoogleTestState } from "@/server/seo/search-actions";

type View = { email: string | null; connected: boolean; unreadable: boolean; property: string; defaultProperty: string; testedAt: string | null; testOk: boolean | null; testError: string | null };

export function GoogleForm({
  view,
  save,
  test,
  clear,
}: {
  view: View;
  save: (prev: GoogleSaveState, formData: FormData) => Promise<GoogleSaveState>;
  test: () => Promise<GoogleTestState>;
  clear: () => Promise<{ ok: true }>;
}) {
  const t = useTranslations("superSearch.connection");
  const format = useFormatter();
  const [state, formAction, pending] = useActionState(save, {});
  const [tested, testAction, testing] = useActionState(test, {});
  const [clearing, startClear] = useTransition();
  const k = state.at ?? 0;
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const lastTest = tested.at ? { ok: !!tested.ok, error: tested.error ?? null } : view.testedAt ? { ok: !!view.testOk, error: view.testError } : null;

  const readFile = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    const area = document.getElementById("google-key") as HTMLTextAreaElement | null;
    if (file && area && file.size < 20_000) area.value = await file.text();
    input.value = "";
  };

  return (
    <div className="space-y-4">
      <p id="google-state" data-connected={view.connected} className="rounded-md border bg-muted/40 p-3 text-sm">
        {view.connected ? t("connectedAs", { email: view.email ?? "" }) : t("notConnected")}
        {view.connected && <span className="block text-muted-foreground">{t("propertyIs", { property: view.property || view.defaultProperty })}</span>}
        {lastTest && view.connected && (
          <span id="google-last-test" className={lastTest.ok ? "block text-emerald-700 dark:text-emerald-400" : "block text-destructive"}>
            {lastTest.ok ? t("testOk") : t(`testErrors.${lastTest.error ?? "google"}`, { email: view.email ?? "", property: view.property || view.defaultProperty })}
            {!tested.at && view.testedAt && <> · {when(view.testedAt)}</>}
          </span>
        )}
      </p>
      {view.unreadable && <p role="alert" className="text-sm text-destructive">{t("unreadable")}</p>}

      <form action={formAction} className="space-y-3" id="google-form" autoComplete="off">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="google-key">{t("key")}</Label>
            <label className="inline-flex cursor-pointer items-center gap-1 text-sm text-primary hover:underline">
              <FileJson className="size-3.5" />
              {t("pickFile")}
              <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void readFile(e.currentTarget)} />
            </label>
          </div>
          <textarea
            key={`key-${k}`}
            id="google-key"
            name="keyFile"
            rows={4}
            spellCheck={false}
            placeholder={view.email ? t("keySaved") : '{ "type": "service_account", ... }'}
            className="w-full rounded-md border bg-transparent px-3 py-2 font-mono text-xs"
            aria-invalid={!!state.error && state.error !== "property"}
          />
          <p className="text-xs text-muted-foreground">{t(view.email ? "keyKeep" : "keyHint")}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="google-property">{t("property")}</Label>
          <Input key={`prop-${k}`} id="google-property" name="property" defaultValue={state.property ?? view.property} placeholder={view.defaultProperty} aria-invalid={state.error === "property"} />
          <p className="text-xs text-muted-foreground">{t("propertyHint", { property: view.defaultProperty })}</p>
        </div>
        {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={pending}>
            <Save className="size-3.5" />
            {t("save")}
          </Button>
          {state.done && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4" />
              {t("saved")}
            </span>
          )}
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        <form action={testAction}>
          <Button type="submit" size="sm" variant="outline" disabled={testing || !view.connected} id="google-test">
            <PlugZap className="size-3.5" />
            {testing ? t("testing") : t("test")}
          </Button>
        </form>
        {view.email && (
          <Button type="button" size="sm" variant="ghost" disabled={clearing} id="google-clear" onClick={() => { if (confirm(t("clearConfirm"))) startClear(async () => void (await clear())); }}>
            <Trash2 className="size-3.5" />
            {t("clear")}
          </Button>
        )}
      </div>
    </div>
  );
}
