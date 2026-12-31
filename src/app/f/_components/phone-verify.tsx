"use client";

// T28.9: the guardian's mobile on a class form that proves it: the number, "send the code", the
// six digits, and a tick when it is right. The proof lives in the form (not in these boxes), so a
// send that comes back with an error keeps it; a changed number has to be proved again.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, MessageSquareText } from "lucide-react";
import { normalizeBdPhone } from "@/lib/bangla";
import type { CodeCheck, CodeRequest } from "@/server/students/entry-phone";
import { field, label } from "../../admission/_components/site-form";

export type Proved = { phone: string; proof: string } | null;
export type PhoneVerifyProps = {
  send: (phone: string) => Promise<CodeRequest>;
  check: (phone: string, code: string) => Promise<CodeCheck>;
  proved: Proved;
  onProved: (p: Proved) => void;
  /** A saved entry's number: already proved when it was sent. */
  savedPhone?: string;
};

export function PhoneVerify({ send, check, proved, onProved, savedPhone, initial, error }: PhoneVerifyProps & { initial: string; error?: React.ReactNode }) {
  const t = useTranslations("studentEntry.phoneCheck");
  const [phone, setPhone] = useState(proved?.phone ?? initial);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ minutes: number; demoCode?: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const p = normalizeBdPhone(phone);
  const done = !!p && (proved?.phone === p || (!!savedPhone && savedPhone === p));

  const ask = () => start(async () => {
    setMessage(null);
    const r = await send(phone);
    if (r.ok) setSent({ minutes: r.minutes, demoCode: r.demoCode });
    else setMessage(r.error === "wait" ? t("errors.wait", { n: r.seconds }) : t(`errors.${r.error}`));
  });
  const confirm = () => start(async () => {
    setMessage(null);
    const r = await check(phone, code);
    if (r.ok) {
      onProved({ phone: r.phone, proof: r.proof });
      setSent(null);
      setCode("");
    } else setMessage(t(`errors.${r.error}`));
  });

  return (
    <div className="sm:col-span-2" id="phone-verify" data-done={done}>
      <label htmlFor="phone" className={label}>{t("label")}</label>
      <div className="flex flex-wrap gap-2">
        <input id="phone" name="phone" type="text" inputMode="tel" maxLength={20} placeholder="01XXXXXXXXX" autoComplete="tel" value={phone}
          onChange={(e) => { setPhone(e.target.value); setSent(null); setMessage(null); }} className={`${field} max-w-60`} aria-invalid={!!error} />
        {!done && (
          <button type="button" onClick={ask} disabled={busy || !p} id="send-code" className="inline-flex h-11 items-center gap-2 border-2 border-[var(--site-main)] px-4 font-semibold text-[var(--site-main)] disabled:opacity-50">
            <MessageSquareText className="size-4" />{sent ? t("sendAgain") : t("send")}
          </button>
        )}
      </div>
      <input type="hidden" name="phoneProof" value={proved?.phone === p ? proved.proof : ""} />
      {done ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#067647]" id="phone-done"><CheckCircle2 className="size-4" />{t("done")}</p>
      ) : (
        <p className="mt-1 text-sm text-[#56616D]">{t("hint")}</p>
      )}
      {sent && !done && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="phone-code" className={label}>{t("codeLabel", { n: sent.minutes })}</label>
            <input id="phone-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} className={`${field} w-36 tracking-widest`} />
          </div>
          <button type="button" onClick={confirm} disabled={busy || code.replace(/\s/g, "").length < 6} id="check-code" className="h-11 bg-[var(--site-main)] px-5 font-semibold text-white disabled:opacity-50">{t("check")}</button>
          {sent.demoCode && <p className="basis-full text-sm text-[#56616D]" id="demo-code">{t("demo", { code: sent.demoCode })}</p>}
        </div>
      )}
      {message && <p className="mt-1 text-sm text-[#B42318]" role="alert">{message}</p>}
      {error}
    </div>
  );
}
