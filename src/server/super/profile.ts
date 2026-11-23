// The super admin's own profile (T6.14), on /super/profile. Plain `db` with schoolId null: the
// super admin belongs to no school. A new email is used only after a code sent to it comes back
// (and the current password is given); the old address is told. Only an HMAC of the code is kept.
import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { normalizeBdPhone } from "@/lib/bangla";
import { audit } from "@/server/audit";
import { codeMinutes } from "@/server/auth/code-minutes";
import { verifyPassword } from "@/server/auth/password";
import { trySendEmail } from "@/server/email/mailer";
import { cleanDisplayName, cleanEmail, EMAIL_CODE_MAX_ATTEMPTS, EMAIL_CODE_MAX_PER_HOUR, isEmail } from "./profile-schema";

const superUser = (userId: number) => ({ id: userId, schoolId: null, isActive: true, roles: { some: { role: "SUPER_ADMIN" as const } } });

export async function superProfile(userId: number) {
  const user = await db.user.findFirst({ where: superUser(userId), select: { displayName: true, email: true, phone: true, lastLoginAt: true } });
  const recent = await db.auditLog.findMany({ where: { userId }, orderBy: { id: "desc" }, take: 20, select: { id: true, action: true, entity: true, schoolId: true, createdAt: true } });
  const pending = await db.emailChangeCode.findFirst({ where: { userId, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { id: "desc" }, select: { newEmail: true, expiresAt: true } });
  return user ? { ...user, recent, pending } : null;
}

/** Name and mobile (shown in the header and the logs; the mobile for the super admin's own use). */
export async function saveSuperProfile(userId: number, input: { displayName: string; phone: string }): Promise<{ ok: true } | { ok: false; error: "displayName" | "phone" }> {
  const name = cleanDisplayName(input.displayName);
  if (!name.ok) return { ok: false, error: "displayName" };
  const phone = input.phone.trim() ? normalizeBdPhone(input.phone) : null;
  if (input.phone.trim() && !phone) return { ok: false, error: "phone" };
  const before = await db.user.findFirstOrThrow({ where: superUser(userId), select: { displayName: true, phone: true } });
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { displayName: name.value, phone } });
    await audit(tx, { schoolId: null, userId, action: "UPDATE", entity: "User", entityId: userId, before, after: { displayName: name.value, phone } });
  });
  return { ok: true };
}

export function hashEmailCode(userId: number, email: string, code: string, secret = process.env.AUTH_SECRET): string {
  if (!secret) throw new Error("AUTH_SECRET is missing. See .env.example.");
  return createHmac("sha256", secret).update(`email-change:${userId}:${email}:${code}`).digest("hex");
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
};

type Send = (to: string, code: string, minutes: number) => Promise<boolean>;
const sendCode: Send = async (to, code, minutes) =>
  (await trySendEmail({
    to,
    subject: "ইমেল যাচাইয়ের কোড / Email verification code",
    text: `নতুন ইমেল ঠিকানা যাচাইয়ের কোড: ${code}\nকোডটি ${minutes} মিনিট বৈধ। আপনি না চাইলে এই ইমেল উপেক্ষা করুন।\n\nYour code to confirm the new email address: ${code}\nValid for ${minutes} minutes. If you didn't ask for it, ignore this email.`,
  })).ok;

export type EmailChangeRequest = { ok: true; minutes: number } | { ok: false; error: "password" | "email" | "same" | "taken" | "tooMany" | "notSent" };

/** Step 1: the current password, then a code to the new address. */
export async function requestEmailChange(userId: number, input: { password: string; newEmail: string }, deps: { send?: Send; now?: Date } = {}): Promise<EmailChangeRequest> {
  const now = deps.now ?? new Date();
  const user = await db.user.findFirst({ where: superUser(userId), select: { email: true, passwordHash: true } });
  if (!user?.passwordHash || !(await verifyPassword(input.password, user.passwordHash))) return { ok: false, error: "password" };
  const email = cleanEmail(input.newEmail);
  if (!isEmail(email)) return { ok: false, error: "email" };
  if (email === user.email) return { ok: false, error: "same" };
  if (await db.user.findFirst({ where: { schoolId: null, email, id: { not: userId } }, select: { id: true } })) return { ok: false, error: "taken" };
  const lastHour = await db.emailChangeCode.count({ where: { userId, createdAt: { gt: new Date(now.getTime() - 3600_000) } } });
  if (lastHour >= EMAIL_CODE_MAX_PER_HOUR) return { ok: false, error: "tooMany" };

  const minutes = (await codeMinutes()).reset;
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await db.emailChangeCode.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } }); // a new code replaces the old
  const row = await db.emailChangeCode.create({ data: { userId, newEmail: email, codeHash: hashEmailCode(userId, email, code), expiresAt: new Date(now.getTime() + minutes * 60_000), createdAt: now } });
  if (!(await (deps.send ?? sendCode)(email, code, minutes))) {
    await db.emailChangeCode.update({ where: { id: row.id }, data: { usedAt: now } });
    return { ok: false, error: "notSent" };
  }
  return { ok: true, minutes };
}

/** Step 2: the code from the new address. Right → the email changes (logged), the old address is told. */
export async function confirmEmailChange(userId: number, rawCode: string, deps: { tellOld?: (oldEmail: string, newEmail: string) => Promise<unknown>; now?: Date } = {}): Promise<{ ok: true; email: string } | { ok: false; error: "invalid" | "taken" }> {
  const now = deps.now ?? new Date();
  const code = rawCode.replace(/\s/g, "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const row = await db.emailChangeCode.findFirst({ where: { userId, usedAt: null, expiresAt: { gt: now } }, orderBy: { id: "desc" } });
  if (!row || row.attempts >= EMAIL_CODE_MAX_ATTEMPTS) return { ok: false, error: "invalid" };
  if (!/^\d{6}$/.test(code) || !same(hashEmailCode(userId, row.newEmail, code), row.codeHash)) {
    const n = row.attempts + 1;
    await db.emailChangeCode.update({ where: { id: row.id }, data: { attempts: n, ...(n >= EMAIL_CODE_MAX_ATTEMPTS ? { usedAt: now } : {}) } });
    return { ok: false, error: "invalid" };
  }
  const taken = await db.emailChangeCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
  if (taken.count !== 1) return { ok: false, error: "invalid" };
  if (await db.user.findFirst({ where: { schoolId: null, email: row.newEmail, id: { not: userId } }, select: { id: true } })) return { ok: false, error: "taken" };
  const before = await db.user.findFirstOrThrow({ where: superUser(userId), select: { email: true } });
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { email: row.newEmail } });
    await audit(tx, { schoolId: null, userId, action: "UPDATE", entity: "User", entityId: userId, before: { email: before.email }, after: { email: row.newEmail } });
  });
  if (before.email) {
    const tell = deps.tellOld ?? ((oldEmail: string, newEmail: string) =>
      trySendEmail({
        to: oldEmail,
        subject: "আপনার ইমেল বদলানো হয়েছে / Your email was changed",
        text: `সুপার অ্যাডমিন অ্যাকাউন্টের ইমেল বদলে ${newEmail} করা হয়েছে। আপনি না করে থাকলে এখনই যোগাযোগ করুন।\n\nThe super admin account's email was changed to ${newEmail}. If this wasn't you, act now.`,
      }));
    await tell(before.email, row.newEmail).catch(() => undefined); // best effort: the change stands
  }
  return { ok: true, email: row.newEmail };
}

/** Every other device logs out (the cookie's version no longer matches); returns the new version for this device. */
export async function logoutOtherDevices(userId: number) {
  const u = await db.$transaction(async (tx) => {
    const updated = await tx.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } }, select: { sessionVersion: true } });
    await tx.auditLog.create({ data: { schoolId: null, userId, action: "LOGOUT_OTHERS", entity: "User", entityId: String(userId) } });
    return updated;
  });
  return u.sessionVersion;
}
