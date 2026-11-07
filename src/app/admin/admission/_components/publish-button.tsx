"use client";

// Publish a circular on the website, or take it back to a draft (T6.9).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Globe, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PublishState } from "@/server/admission/admission-actions";

export function PublishButton({ action, published }: { action: () => Promise<PublishState>; published: boolean }) {
  const t = useTranslations("onlineAdmission");
  const [state, formAction, pending] = useActionState<PublishState>(() => action(), {});
  return (
    <form action={formAction} className="space-y-1">
      {published ? (
        <Button type="submit" variant="outline" disabled={pending} id="circular-unpublish"><Undo2 className="size-4" />{t("unpublish")}</Button>
      ) : (
        <Button type="submit" disabled={pending} id="circular-publish"><Globe className="size-4" />{t("publish")}</Button>
      )}
      {state.error && <p role="alert" className="text-sm text-destructive" id="publish-error">{t(`publishErrors.${state.error}`)}</p>}
    </form>
  );
}
