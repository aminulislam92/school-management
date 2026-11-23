// Guardian login with a code by SMS (US-1.2, T5.11). Uses the plain `db` with an explicit
// schoolId (nobody is logged in yet; the school comes from the domain).
//   request  a 6-digit code to the number, valid as long as the super admin set (T14.7,
//            codeMinutes; 5 by default). Always the same answer, whether
//            or not the number belongs to a guardian here (nobody can test numbers): a code
//            row is written either way, so the limits (one a minute, OTP_MAX_PER_HOUR an
//            hour) work the same; the SMS goes only to a real guardian with a child studying
//            here. The SMS costs the school one credit, like any other.
//   verify   the newest unused code; OTP_MAX_ATTEMPTS wrong tries and it is dead. Right →
//            the guardian's login account (made the first time: role GUARDIAN, no password),
//            linked to the guardian. A number that belongs to a staff account must use the
//            password: a code by SMS is not enough for staff powers.
// Codes are stored only as an HMAC (AUTH_SECRET), tied to the school and the number.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { normalizeBdPhone } from "@/lib/bangla";
import { forSchool } from "@/server/db/school-db";
import { DEFAULT_SMS_TEMPLATES } from "@/server/school-defaults";
import { smsInt, smsLocale } from "@/server/sms/auto-text";
import { fillTemplate } from "@/server/sms/parts";
import { enqueueSms } from "@/server/sms/queue";
import type { AuthUser } from "./authenticate";
import { codeMinutes } from "./code-minutes";

export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_RESEND_SECONDS = 60;

export function hashOtp(schoolId: number, phone: string, code: string, secret = process.env.AUTH_SECRET): string {
  if (!secret) throw new Error("AUTH_SECRET is missing. See .env.example.");
  return createHmac("sha256", secret).update(`otp:${schoolId}:${phone}:${code}`).digest("hex");
}
/** Development only: say in the `npm run dev` terminal why a code went (or didn't) — the page always says "sent". */
const devNote = (text: string) => {
  if (process.env.NODE_ENV !== "production") console.log(`\n[DEV] Login code (OTP): ${text}\n`);
};

const same = (a: string, b: string) => {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
};

/** A guardian here with at least one child studying now. */
const studyingChild = { students: { some: { student: { status: "ACTIVE" as const } } } };

export type OtpRequest =
  | { ok: true; phone: string; messageId: number | null; minutes: number }
  | { ok: false; error: "phone" }
  | { ok: false; error: "wait"; seconds: number }
  | { ok: false; error: "tooMany" }
  | { ok: false; error: "credits" };

export async function requestOtp(schoolId: number, rawPhone: string, now = new Date()): Promise<OtpRequest> {
  const phone = normalizeBdPhone(rawPhone);
  if (!phone) return { ok: false, error: "phone" };
  const recent = await db.otpCode.findMany({
    where: { schoolId, phone, createdAt: { gt: new Date(now.getTime() - 3600_000) } },
    orderBy: { createdAt: "desc" }, select: { createdAt: true },
  });
  const since = recent[0] ? (now.getTime() - recent[0].createdAt.getTime()) / 1000 : Infinity;
  if (since < OTP_RESEND_SECONDS) return { ok: false, error: "wait", seconds: Math.ceil(OTP_RESEND_SECONDS - since) };
  if (recent.length >= OTP_MAX_PER_HOUR) return { ok: false, error: "tooMany" };

  const minutes = (await codeMinutes()).otp;
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  // a new code replaces any older unused one
  await db.otpCode.updateMany({ where: { schoolId, phone, usedAt: null }, data: { usedAt: now } });
  const row = await db.otpCode.create({ data: { schoolId, phone, codeHash: hashOtp(schoolId, phone, code), expiresAt: new Date(now.getTime() + minutes * 60_000), createdAt: now } });

  const guardian = await db.guardian.findFirst({ where: { schoolId, phone, ...studyingChild }, select: { id: true } });
  if (!guardian) {
    devNote(`${phone} is not a guardian here with a child studying now — no SMS sent (the page still says "sent", so nobody can test numbers).`);
    return { ok: true, phone, messageId: null, minutes };
  }

  const [setting, tpl] = await Promise.all([
    db.schoolSetting.findUnique({ where: { schoolId }, select: { defaultLocale: true } }),
    db.smsTemplate.findFirst({ where: { schoolId, key: "OTP" }, select: { bodyBn: true, bodyEn: true } }),
  ]);
  const l = smsLocale(setting?.defaultLocale);
  const t = tpl ?? DEFAULT_SMS_TEMPLATES.find((d) => d.key === "OTP")!;
  const digits = l === "bn" ? code.replace(/\d/g, (d) => smsInt(Number(d), "bn")) : code;
  const body = fillTemplate(l === "bn" ? t.bodyBn : t.bodyEn, { code: digits, minutes: smsInt(minutes, l) }).text;
  const refKey = `otp:${row.id}`;
  const q = await enqueueSms(forSchool(schoolId), schoolId, [{ to: phone, body, refKey }], "OTP");
  if (!q.ok) {
    devNote(`no SMS to ${phone}: ${q.error}${q.error === "credits" ? " (the school has no SMS credits left)" : ""}.`);
    await db.otpCode.update({ where: { id: row.id }, data: { usedAt: now } });
    if (q.error === "credits") return { ok: false, error: "credits" };
    return { ok: true, phone, messageId: null, minutes };
  }
  const m = await db.smsMessage.findFirst({ where: { schoolId, refKey }, select: { id: true } });
  devNote(`code ${code} for ${phone} — queued as SMS #${m?.id} (see SMS → logs for what happened to it).`);
  return { ok: true, phone, messageId: m?.id ?? null, minutes };
}

export type OtpVerify = { ok: true; user: AuthUser } | { ok: false; error: "invalid" | "inactive" | "usePassword" };

export async function verifyOtp(schoolId: number, rawPhone: string, rawCode: string, now = new Date()): Promise<OtpVerify> {
  const phone = normalizeBdPhone(rawPhone);
  const code = rawCode.replace(/\s/g, "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  if (!phone) return { ok: false, error: "invalid" };
  const otp = await db.otpCode.findFirst({ where: { schoolId, phone, usedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } });
  if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, error: "invalid" };
  if (!/^\d{6}$/.test(code) || !same(hashOtp(schoolId, phone, code), otp.codeHash)) {
    const n = otp.attempts + 1;
    await db.otpCode.update({ where: { id: otp.id }, data: { attempts: n, ...(n >= OTP_MAX_ATTEMPTS ? { usedAt: now } : {}) } });
    return { ok: false, error: "invalid" };
  }
  // used once, even if what follows refuses
  const taken = await db.otpCode.updateMany({ where: { id: otp.id, usedAt: null }, data: { usedAt: now } });
  if (taken.count !== 1) return { ok: false, error: "invalid" };

  const guardian = await db.guardian.findFirst({ where: { schoolId, phone, ...studyingChild }, select: { id: true, userId: true } });
  if (!guardian) return { ok: false, error: "invalid" };

  let user = await db.user.findFirst({ where: { schoolId, phone }, include: { roles: { select: { role: true } } } });
  if (user && user.roles.some((r) => r.role !== "GUARDIAN")) return { ok: false, error: "usePassword" };
  if (user && !user.isActive) return { ok: false, error: "inactive" };
  if (!user) {
    user = await db.user.create({ data: { schoolId, phone, roles: { create: [{ role: "GUARDIAN" }] } }, include: { roles: { select: { role: true } } } });
  } else if (user.roles.length === 0) {
    await db.userRole.create({ data: { userId: user.id, role: "GUARDIAN" } });
  }
  await db.$transaction([
    db.guardian.update({ where: { id: guardian.id }, data: { userId: user.id } }),
    db.user.update({ where: { id: user.id }, data: { lastLoginAt: now, failedLoginCount: 0, lockedUntil: null } }),
    db.auditLog.create({ data: { schoolId, userId: user.id, action: "OTP_LOGIN", entity: "User", entityId: String(user.id) } }),
  ]);
  return { ok: true, user: { id: user.id, schoolId, roles: ["GUARDIAN"], mustChangePassword: false, sessionVersion: user.sessionVersion } };
}
