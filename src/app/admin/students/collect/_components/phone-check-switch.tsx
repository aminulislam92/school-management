"use client";

// T28.9: the guardian's mobile proved by an SMS code on this class's form — off by default; each
// code costs the school one SMS credit, so turning it on is asked first.
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { ShieldCheck } from "lucide-react";

export function PhoneCheckSwitch({ on, credits, action }: { on: boolean; credits: number; action: (on: boolean) => Promise<void> }) {
  const t = useTranslations("entryOffice.phoneCheck");
  const [busy, start] = useTransition();
  return (
    <label className="inline-flex items-center gap-2 text-sm" data-phone-check={on}>
      <input
        type="checkbox"
        className="size-4 accent-primary"
        checked={on}
        disabled={busy}
        onChange={(e) => {
          const next = e.target.checked;
          if (next && !confirm(t("confirm", { n: credits }))) return;
          start(() => action(next));
        }}
      />
      <ShieldCheck className="size-4 text-muted-foreground" />
      {t("label")}
      <span className="text-muted-foreground">{t(on ? "onHint" : "offHint")}</span>
    </label>
  );
}
