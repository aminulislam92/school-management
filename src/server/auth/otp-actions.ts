"use server";

import { redirect } from "next/navigation";
import { getCurrentSchool, getTenantHost } from "@/lib/tenant";
import { schoolHas } from "@/server/school/plan-access";
import { kickSms } from "@/server/sms/kick";
import { createSession } from "./dal";
import { OTP_RESEND_SECONDS, requestOtp, verifyOtp } from "./otp";

export type OtpState = {
  step: "phone" | "code";
  phone?: string;
  error?: "required" | "phone" | "wait" | "tooMany" | "credits" | "invalid" | "inactive" | "usePassword" | "noSchool" | "schoolClosed" | "noPortal";
  seconds?: number;
  resent?: boolean;
  /** the code just sent (T14.7): its countdown on the page — `at` tells a new code from the same one */
  code?: { at: number; expiresIn: number; resendIn: number; minutes: number };
};

/** /login/otp in two steps (the form sends `step`): send a code, then check it. Guardians only, school sites only. */
export async function otpAction(prev: OtpState, formData: FormData): Promise<OtpState> {
  const step = String(formData.get("step") ?? "request");
  const phone = String(formData.get("phone") ?? "").trim();
  const back: OtpState["step"] = step === "verify" ? "code" : "phone";
  if (!phone) return { step: "phone", error: "required" };

  // The school comes from the domain, never from the form.
  const tenant = await getTenantHost();
  if (tenant.kind === "root") return { step: "phone", phone, error: "noSchool" };
  const school = await getCurrentSchool();
  if (!school) return { step: "phone", phone, error: "noSchool" };
  if (school.status !== "ACTIVE") return { step: back, phone, error: "schoolClosed" };
  // The portal isn't in the school's plan (T6.6): no code is sent (no SMS spent).
  if (!(await schoolHas(school.id, "portal"))) return { step: "phone", phone, error: "noPortal" };

  if (step === "verify") {
    const r = await verifyOtp(school.id, phone, String(formData.get("code") ?? ""));
    if (!r.ok) return { step: "code", phone, error: r.error, code: prev.code }; // the same code: its countdown goes on
    await createSession({ uid: r.user.id, sch: r.user.schoolId, roles: r.user.roles, ver: r.user.sessionVersion });
    redirect("/portal");
  }

  const r = await requestOtp(school.id, phone);
  if (!r.ok) {
    // "send again" problems stay on the code step
    const where: OtpState["step"] = step === "resend" && r.error !== "phone" ? "code" : "phone";
    return { step: where, phone, error: r.error, seconds: r.error === "wait" ? r.seconds : undefined, code: where === "code" ? prev.code : undefined };
  }
  if (r.messageId) kickSms([r.messageId]);
  // The same countdown whether or not the number is a guardian's (nobody can test numbers);
  // only a display — the server checks the code's time itself.
  return { step: "code", phone: r.phone, resent: step === "resend", code: { at: Date.now(), expiresIn: r.minutes * 60, resendIn: OTP_RESEND_SECONDS, minutes: r.minutes } };
}
