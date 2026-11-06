// How a password-reset code reaches the user (T5.11): by SMS to their own mobile number, when
// they are a school's user with one (the school pays one credit, like any SMS). Otherwise
// (super admin, a student logging in with a Student ID, no credits) printed in the server
// terminal during development only; in production the school admin resets the password
// from the Users page.
import { forSchool } from "@/server/db/school-db";
import { db } from "@/lib/db";
import { smsLocale } from "@/server/sms/auto-text";
import { kickSms } from "@/server/sms/kick";
import { enqueueSms } from "@/server/sms/queue";

export type ResetRecipient = {
  userId: number;
  schoolId: number | null;
  email: string | null;
  phone: string | null;
  username: string | null;
};

export type DeliverResetCode = (to: ResetRecipient, code: string) => Promise<void>;

const BODY = {
  bn: (code: string) => `পাসওয়ার্ড রিসেটের কোড ${code.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)])}। ১০ মিনিট বৈধ। কাউকে জানাবেন না।`,
  en: (code: string) => `Your password reset code is ${code}. Valid for 10 minutes. Do not share it.`,
};

export const deliverResetCode: DeliverResetCode = async (to, code) => {
  if (to.schoolId !== null && to.phone) {
    const setting = await db.schoolSetting.findUnique({ where: { schoolId: to.schoolId }, select: { defaultLocale: true } });
    const refKey = `reset:${to.userId}:${Date.now()}`;
    const q = await enqueueSms(forSchool(to.schoolId), to.schoolId, [{ to: to.phone, body: BODY[smsLocale(setting?.defaultLocale)](code), refKey }], "OTP");
    if (q.ok) {
      const m = await db.smsMessage.findFirst({ where: { schoolId: to.schoolId, refKey }, select: { id: true } });
      if (m) kickSms([m.id]);
      return;
    }
  }
  const who = to.email ?? to.phone ?? to.username ?? `user #${to.userId}`;
  if (process.env.NODE_ENV === "production") {
    console.warn(`[password-reset] code requested for ${who}, but it could not be sent by SMS`);
    return;
  }
  console.log(`\n[DEV] Password reset code for ${who}: ${code}  (valid 10 minutes)\n`);
};
