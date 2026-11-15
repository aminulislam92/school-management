"use client";

// "Find my application": the application number (or, if it's lost, the child's birth
// registration number) and the mobile given in it (T6.9).
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { findApplicationAction, type FindState } from "@/server/admission/apply-actions";
import { field, label } from "./site-form";

export function FindForm() {
  const t = useTranslations("apply");
  const [state, action, pending] = useActionState<FindState, FormData>(findApplicationAction, {});
  const router = useRouter();
  useEffect(() => {
    if (state.token) router.push(`/admission/a/${state.token}`);
  }, [state.token, router]);
  return (
    <form action={action} className="mt-4 grid max-w-xl gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" id="find-form">
      <div key={`a${state.at ?? 0}`}>
        <label htmlFor="find-appNo" className={label}>{t("appNoOrBirthReg")}</label>
        <input id="find-appNo" name="appNo" defaultValue={state.values?.appNo} placeholder={t("appNoOrBirthRegHint")} inputMode="numeric" className={field} autoComplete="off" />
      </div>
      <div key={`p${state.at ?? 0}`}>
        <label htmlFor="find-phone" className={label}>{t("phoneGiven")}</label>
        <input id="find-phone" name="phone" defaultValue={state.values?.phone} inputMode="tel" placeholder="01XXXXXXXXX" className={field} autoComplete="tel" />
      </div>
      <button type="submit" disabled={pending} className="inline-flex h-11 items-center justify-center gap-1.5 border-2 border-[var(--site-main)] px-4 font-medium text-[var(--site-main)] hover:bg-[var(--site-tint)] disabled:opacity-60">
        <Search className="size-4" />{t("find")}
      </button>
      {state.error && <p role="alert" className="text-sm text-[#B42318] sm:col-span-3" id="find-error">{t(`findErrors.${state.error}`)}</p>}
    </form>
  );
}
