"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { saveMaintenance } from "./maintenance";
import { parseMaintenanceForm, type MaintenanceFormError } from "./maintenance-schema";
import { trySendEmail, type SendFailure } from "@/server/email/mailer";
import { parseSmtpForm, type SmtpField } from "@/server/email/smtp-schema";
import { activeSmtp, clearSmtp, recentSmtpTests, recordSmtpTest, saveSmtp, SMTP_TESTS_PER_10_MIN } from "@/server/email/smtp-settings";
import { type CodeKind, type CodeMinutes, parseCodeMinutes } from "./code-rules";
import { saveCodeMinutes, savePdfCredit } from "./platform-settings";
import { saveFooterCredit } from "./footer-credit";
import { type FooterCreditField, parseFooterCredit } from "./footer-credit-schema";

export type PdfCreditState = { error?: "long" | "html"; done?: boolean; value?: string; at?: number };

export async function savePdfCreditAction(_prev: PdfCreditState, formData: FormData): Promise<PdfCreditState> {
  const user = await assertPermission("super.manage");
  const value = String(formData.get("pdfCredit") ?? "");
  const r = await savePdfCredit(value, user.id);
  if (!r.ok) return { error: r.error, value, at: Date.now() };
  revalidatePath("/super/settings");
  return { done: true, at: Date.now() };
}

export type FooterCreditState = { error?: FooterCreditField; done?: boolean; values?: { on: boolean; text: string; name: string; url: string }; at?: number };

/** The credit line at the bottom of every school's website: on/off, the words, the link. */
export async function saveFooterCreditAction(_prev: FooterCreditState, formData: FormData): Promise<FooterCreditState> {
  const user = await assertPermission("super.manage");
  const get = (k: string) => (formData.get(k) as string | null) ?? null;
  const values = { on: get("on") === "on", text: get("text") ?? "", name: get("name") ?? "", url: get("url") ?? "" };
  const r = parseFooterCredit(get);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  await saveFooterCredit(r.value, user.id);
  revalidatePath("/super/settings");
  return { done: true, values: { ...r.value, url: r.value.url ?? "" }, at: Date.now() };
}

export type MaintenanceState = {
  error?: MaintenanceFormError;
  done?: boolean;
  values?: { on: boolean; note: string; until: string };
  at?: number;
};

/** Maintenance mode on/off (T7.10). Schools' sites follow within ~10 seconds. */
export async function saveMaintenanceAction(_prev: MaintenanceState, formData: FormData): Promise<MaintenanceState> {
  const user = await assertPermission("super.manage");
  const get = (name: string) => (formData.get(name) as string | null) ?? null;
  const r = parseMaintenanceForm(get);
  if (!r.ok) {
    return { error: r.error, values: { on: get("on") === "on", note: get("note") ?? "", until: get("until") ?? "" }, at: Date.now() };
  }
  await saveMaintenance(r.value, user.id);
  revalidatePath("/super/settings");
  return { done: true, at: Date.now() };
}

export type CodeMinutesState = { error?: CodeKind; done?: boolean; values?: Record<CodeKind, string>; at?: number };

/** How long a login code and a password reset code stay valid (T14.7); codes already sent keep theirs. */
export async function saveCodeMinutesAction(_prev: CodeMinutesState, formData: FormData): Promise<CodeMinutesState> {
  const user = await assertPermission("super.manage");
  const get = (name: CodeKind) => (formData.get(name) as string | null) ?? null;
  const r = parseCodeMinutes(get);
  if (!r.ok) return { error: r.error, values: { otp: get("otp") ?? "", reset: get("reset") ?? "" }, at: Date.now() };
  await saveCodeMinutes(r.value satisfies CodeMinutes, user.id);
  revalidatePath("/super/settings");
  return { done: true, at: Date.now() };
}

const SMTP_FIELDS = ["host", "port", "security", "user", "from", "fromName"] as const;
export type SmtpState = { error?: SmtpField | "key"; done?: boolean; values?: Record<(typeof SMTP_FIELDS)[number], string>; at?: number };

/** The platform's mail server (T6.13). A blank password keeps the saved one; the password never comes back. */
export async function saveSmtpAction(_prev: SmtpState, formData: FormData): Promise<SmtpState> {
  const user = await assertPermission("super.manage");
  const get = (name: SmtpField) => (formData.get(name) as string | null) ?? null;
  const values = Object.fromEntries(SMTP_FIELDS.map((k) => [k, get(k) ?? ""])) as Required<SmtpState>["values"]; // never the password
  const r = parseSmtpForm(get, { allowLocal: process.env.NODE_ENV !== "production" });
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  const saved = await saveSmtp(r.value, user.id);
  if (!saved.ok) return { error: saved.error, values, at: Date.now() };
  revalidatePath("/super/settings");
  return { done: true, at: Date.now() };
}

/** Forget the saved server: .env's SMTP_* again (or no email). */
export async function clearSmtpAction(): Promise<{ ok: true }> {
  const user = await assertPermission("super.manage");
  await clearSmtp(user.id);
  revalidatePath("/super/settings");
  return { ok: true };
}

export type SmtpTestState = { ok?: boolean; error?: SendFailure | "noEmail" | "tooMany"; to?: string; at?: number };

/** A test email to the super admin's own address only (the form can't mail anyone else); 5 in 10 minutes. */
export async function testSmtpAction(): Promise<SmtpTestState> {
  const user = await assertPermission("super.manage");
  if (!user.email) return { error: "noEmail", at: Date.now() };
  if ((await recentSmtpTests(user.id)) >= SMTP_TESTS_PER_10_MIN) return { error: "tooMany", at: Date.now() };
  const config = await activeSmtp({ fresh: true }); // what was just saved
  const r = await trySendEmail(
    {
      to: user.email,
      subject: "পরীক্ষা ইমেল / Test email",
      text: "এই ইমেলটি এসেছে মানে সুপার অ্যাডমিনের ইমেল (SMTP) সেটিং কাজ করছে।\n\nThis email came, so the super admin's email (SMTP) setting works.",
    },
    config,
  );
  await recordSmtpTest(user.id, { ok: r.ok, reason: r.ok ? undefined : r.reason, host: config?.host ?? null, source: config?.source ?? null });
  revalidatePath("/super/settings");
  return r.ok ? { ok: true, to: user.email, at: Date.now() } : { error: r.reason, at: Date.now() };
}
