// How a password-reset code reaches the user (T5.11): by email when email is set up (the super
// admin's mail server, T6.13, else .env SMTP_*)
// and the account has an address, by SMS to their own mobile when they are a school's user with
// one (the school pays one credit) — what they typed decides which is tried first
// (reset-channels.ts), the other is the fallback. Otherwise printed in the server terminal during
// development only; in production the school admin resets the password from the Users page.
import { forSchool } from "@/server/db/school-db";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/server/email/mailer";
import { smsLocale } from "@/server/sms/auto-text";
import { kickSms } from "@/server/sms/kick";
import { enqueueSms } from "@/server/sms/queue";
import { resetChannels } from "./reset-channels";

export type ResetRecipient = {
  userId: number;
  schoolId: number | null;
  email: string | null;
  phone: string | null;
  username: string | null;
  /** what the person typed: an email, a mobile number or a Student ID */
  via: "email" | "phone" | "username";
};

export type DeliverResetCode = (to: ResetRecipient, code: string, minutes: number) => Promise<void>;

const bnDigits = (s: string) => s.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

const BODY = {
  bn: (code: string, minutes: number) => `পাসওয়ার্ড রিসেটের কোড ${bnDigits(code)}। ${bnDigits(String(minutes))} মিনিট বৈধ। কাউকে জানাবেন না।`,
  en: (code: string, minutes: number) => `Your password reset code is ${code}. Valid for ${minutes} minutes. Do not share it.`,
};

const EMAIL = {
  bn: { subject: "পাসওয়ার্ড রিসেটের কোড", text: (code: string, minutes: number) => `আপনার পাসওয়ার্ড রিসেটের কোড: ${code}\n\nকোডটি ${bnDigits(String(minutes))} মিনিট বৈধ। কাউকে জানাবেন না।\nআপনি কোড না চেয়ে থাকলে এই ইমেইলটি উপেক্ষা করুন; আপনার পাসওয়ার্ড বদলাবে না।` },
  en: { subject: "Password reset code", text: (code: string, minutes: number) => `Your password reset code: ${code}\n\nIt is valid for ${minutes} minutes. Do not share it.\nIf you did not ask for it, ignore this email; your password stays the same.` },
};

export const deliverResetCode: DeliverResetCode = async (to, code, minutes) => {
  const school = to.schoolId === null ? null : await db.school.findUnique({ where: { id: to.schoolId }, select: { nameBn: true, nameEn: true, setting: { select: { defaultLocale: true } } } });
  const locale = smtpLocale(school);
  for (const channel of resetChannels(to.via, to, await emailEnabled())) {
    if (channel === "email" && to.email) {
      const fromName = school ? (locale === "bn" ? school.nameBn : school.nameEn) : undefined;
      if (await sendEmail({ to: to.email, subject: EMAIL[locale].subject, text: EMAIL[locale].text(code, minutes), fromName })) return;
    }
    if (channel === "sms" && to.schoolId !== null && to.phone) {
      const refKey = `reset:${to.userId}:${Date.now()}`;
      const q = await enqueueSms(forSchool(to.schoolId), to.schoolId, [{ to: to.phone, body: BODY[locale](code, minutes), refKey }], "OTP");
      if (q.ok) {
        const m = await db.smsMessage.findFirst({ where: { schoolId: to.schoolId, refKey }, select: { id: true } });
        if (m) kickSms([m.id]);
        return;
      }
    }
  }
  const who = to.email ?? to.phone ?? to.username ?? `user #${to.userId}`;
  if (process.env.NODE_ENV === "production") {
    console.warn(`[password-reset] code requested for ${who}, but it could not be sent by email or SMS`);
    return;
  }
  console.log(`\n[DEV] Password reset code for ${who}: ${code}  (valid 10 minutes)\n`);
};

const smtpLocale = (school: { setting: { defaultLocale: string | null } | null } | null) => smsLocale(school?.setting?.defaultLocale);
