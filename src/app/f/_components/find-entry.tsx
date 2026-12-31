"use client";

// "What I sent": the entry number and the mobile given in it open the family's own copy.
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { findEntryAction, type FindEntryState } from "@/server/students/entry-actions";
import { field, label } from "../../admission/_components/site-form";

export function FindEntry() {
  const t = useTranslations("studentEntry.find");
  const [state, action, pending] = useActionState<FindEntryState, FormData>(findEntryAction, {});
  const router = useRouter();
  useEffect(() => {
    if (state.token) router.push(`/f/e/${state.token}`);
  }, [state.token, router]);
  return (
    <form action={action} className="mt-3 grid max-w-xl gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" id="find-entry">
      <div key={`n${state.at ?? 0}`}><label htmlFor="find-no" className={label}>{t("no")}</label><input id="find-no" name="no" inputMode="numeric" defaultValue={state.values?.no} autoComplete="off" className={field} /></div>
      <div key={`p${state.at ?? 0}`}><label htmlFor="find-phone" className={label}>{t("phone")}</label><input id="find-phone" name="phone" inputMode="tel" defaultValue={state.values?.phone} autoComplete="tel" placeholder="01XXXXXXXXX" className={field} /></div>
      <button type="submit" disabled={pending} className="h-11 border-2 border-[var(--site-main)] px-4 font-medium text-[var(--site-main)] hover:bg-[var(--site-tint)] disabled:opacity-60">{t("go")}</button>
      {state.error && <p role="alert" className="text-sm text-[#B42318] sm:col-span-3">{t("notFound")}</p>}
    </form>
  );
}
