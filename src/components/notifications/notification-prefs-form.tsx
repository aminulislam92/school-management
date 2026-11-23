"use client";

// Which notifications one gets (T14.6): a switch per group of this panel, saved for the person.
// Uncontrolled checkboxes (defaultChecked) keyed by the save, as forms here do.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NotificationPrefsState } from "@/server/notifications/notification-actions";

export function NotificationPrefsForm({
  action,
  panel,
  groups,
}: {
  action: (prev: NotificationPrefsState, formData: FormData) => Promise<NotificationPrefsState>;
  panel: "staff" | "portal";
  groups: { key: string; on: boolean }[];
}) {
  const t = useTranslations("notifications.prefs");
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4 rounded-md border p-4" id="notification-prefs">
      <input type="hidden" name="panel" value={panel} />
      <div>
        <h2 className="font-medium">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t(panel === "portal" ? "hintPortal" : "hintStaff")}</p>
      </div>
      <div key={state.at ?? 0} className="space-y-3">
        {groups.map((g) => (
          <label key={g.key} className="flex items-start gap-3 text-sm" data-group={g.key}>
            <input type="checkbox" name="on" value={g.key} defaultChecked={g.on} className="mt-0.5 size-4" />
            <span>
              <span className="block font-medium">{t(`groups.${g.key}`)}</span>
              <span className="block text-muted-foreground">{t(`groupHints.${g.key}`)}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>{t("save")}</Button>
        {state.ok && (
          <span className="flex items-center gap-1 text-sm text-green-700" role="status">
            <CheckCircle2 className="size-4" aria-hidden /> {t("saved")}
          </span>
        )}
        {state.error && <span className="text-sm text-destructive" role="alert">{t("error")}</span>}
      </div>
      {panel === "staff" && <p className="text-xs text-muted-foreground">{t("alwaysOn")}</p>}
    </form>
  );
}
