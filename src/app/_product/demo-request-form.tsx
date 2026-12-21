"use client";

// "Want a free demo?": name, school, district, students, mobile, a note. Saved as a lead for the
// super admin (/super/leads), who also gets an SMS. A hidden box catches scripts. A wrong box
// shakes once (each try remounts it), and on success a tick draws itself (globals.css .pl-*).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Send } from "lucide-react";
import { requestDemoAction, type DemoRequestState } from "@/server/product/product-actions";

const BOX = "mt-1.5 block w-full min-h-11 rounded-xl border border-[#CFDDD5] bg-white px-3.5 py-2 text-base text-[#1B2420] focus-visible:outline-2 focus-visible:outline-[#0E3B2B] aria-[invalid=true]:border-red-600";

export function DemoRequestForm() {
  const t = useTranslations("productSite.request");
  const [state, action, pending] = useActionState<DemoRequestState, FormData>(requestDemoAction, {});
  if (state.done) {
    return (
      <p role="status" id="demo-request-done" className="flex items-center gap-3 rounded-2xl bg-white p-6 text-lg font-semibold text-[#0E3B2B]">
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#1F7A4D" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
          <circle cx="20" cy="20" r="17" className="pl-draw" style={{ "--pl-len": 107 } as React.CSSProperties} />
          <path d="m12.5 20.5 5 5 10-11" className="pl-draw-late" style={{ "--pl-len": 22 } as React.CSSProperties} />
        </svg>
        <span className="pl-after">{t("done")}</span>
      </p>
    );
  }
  const v = state.values;
  const err = (k: keyof NonNullable<DemoRequestState["errors"]>) => state.errors?.[k];
  const field = (name: "name" | "school" | "district" | "students" | "phone", props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`dr-${name}`} className="text-sm font-medium text-[#2C3833]">{t(name)}</label>
      <input key={`${name}-${state.at ?? 0}`} id={`dr-${name}`} name={name} defaultValue={v?.[name] ?? ""} aria-invalid={!!err(name)} aria-describedby={err(name) ? `dr-${name}-err` : undefined} className={`${BOX} pl-shake`} {...props} />
      {err(name) && <p id={`dr-${name}-err`} className="mt-1 text-sm text-red-700">{t(`errors.${err(name) as "required"}`)}</p>}
    </div>
  );
  return (
    <form action={action} id="demo-request-form" className="grid gap-4 rounded-2xl bg-white p-6 sm:grid-cols-2 sm:p-8">
      {field("name", { required: true, maxLength: 100, autoComplete: "name" })}
      {field("phone", { required: true, inputMode: "tel", maxLength: 20, autoComplete: "tel", placeholder: "01XXXXXXXXX" })}
      {field("school", { required: true, maxLength: 150 })}
      {field("district", { maxLength: 60 })}
      {field("students", { inputMode: "numeric", maxLength: 5 })}
      <div className="sm:col-span-2">
        <label htmlFor="dr-message" className="text-sm font-medium text-[#2C3833]">{t("message")}</label>
        <textarea key={`message-${state.at ?? 0}`} id="dr-message" name="message" rows={3} maxLength={500} defaultValue={v?.message ?? ""} className={BOX} />
      </div>
      {/* people don't see this box; a script fills it */}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label htmlFor="dr-website">Website</label>
        <input id="dr-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {state.error && state.error !== "fields" && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{t(`errors.${state.error}`)}</p>}
      {state.error === "fields" && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{t("errors.fields")}</p>}
      <div className="sm:col-span-2">
        {/* a paper plane after the words, which lifts a little toward the corner on hover */}
        <button type="submit" disabled={pending} className={`group ${pending ? "" : "pl-breathe"} inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-[#0E3B2B] px-7 text-lg font-semibold text-white hover:bg-[#145C42] disabled:opacity-70`}>
          {pending ? t("sending") : t("send")}
          {pending ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : (
            <Send className="size-5 transition-transform duration-200 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5" aria-hidden />
          )}
        </button>
      </div>
    </form>
  );
}
