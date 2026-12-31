// T28.9: proving the guardian's mobile on a class entry form that asks for it (phoneCheck). The
// family asks for a code, it goes by SMS (one credit of the school's, like any SMS), they type it,
// and a right code gives a proof the form sends with the child (entry-guard.ts). Every code is
// money, so the limits are on the number, the internet address and the whole school a day.
// A demo school sends nothing: the code is shown on the screen instead.
import "server-only";
import { randomInt, timingSafeEqual } from "node:crypto";
import { normalizeBdPhone } from "@/lib/bangla";
import { codeMinutes } from "@/server/auth/code-minutes";
import type { SchoolDb } from "@/server/db/school-db";
import { isDemoSchool } from "@/server/demo/demo-guard";
import { smsInt, smsLocale } from "@/server/sms/auto-text";
import { enqueueSms } from "@/server/sms/queue";
import { entriesOnline, type EntryForm } from "./entries";
import {
  CODE_ATTEMPTS, CODE_PER_IP_HOUR, CODE_PER_PHONE_HOUR, CODE_PER_SCHOOL_DAY, CODE_RESEND_SECONDS, cleanCode, hashEntryCode, makePhoneProof,
} from "./entry-guard";
import { formOpen } from "./entry-schema";

export type CodeRequest =
  | { ok: true; phone: string; minutes: number; demoCode?: string }
  | { ok: false; error: "closed" | "off" | "phone" | "tooMany" | "busyDay" | "credits" | "sms" }
  | { ok: false; error: "wait"; seconds: number };

/** The text, in the school's language: short, one SMS part. */
export function codeText(code: string, minutes: number, locale: "bn" | "en") {
  return locale === "bn"
    ? `তথ্য ফরমের যাচাই কোড ${code.replace(/\d/g, (d) => smsInt(Number(d), "bn"))}। ${smsInt(minutes, "bn")} মিনিট বৈধ। কাউকে জানাবেন না।`
    : `Your entry form code is ${code}. Valid for ${minutes} minutes. Do not share it.`;
}

export async function requestEntryCode(sdb: SchoolDb, schoolId: number, form: EntryForm, rawPhone: string, ip: string | null, now = new Date()): Promise<CodeRequest> {
  if (!form.phoneCheck) return { ok: false, error: "off" };
  if (!formOpen(form, now) || !(await entriesOnline(schoolId, now))) return { ok: false, error: "closed" };
  const phone = normalizeBdPhone(rawPhone);
  if (!phone) return { ok: false, error: "phone" };
  const hour = new Date(now.getTime() - 3600_000);
  const [last, perPhone, perIp, perDay] = await Promise.all([
    sdb.entryPhoneCode.findFirst({ where: { phone }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    sdb.entryPhoneCode.count({ where: { phone, createdAt: { gt: hour } } }),
    ip ? sdb.entryPhoneCode.count({ where: { ip, createdAt: { gt: hour } } }) : 0,
    sdb.entryPhoneCode.count({ where: { createdAt: { gt: new Date(now.getTime() - 24 * 3600_000) } } }),
  ]);
  const since = last ? (now.getTime() - last.createdAt.getTime()) / 1000 : Infinity;
  if (since < CODE_RESEND_SECONDS) return { ok: false, error: "wait", seconds: Math.ceil(CODE_RESEND_SECONDS - since) };
  if (perPhone >= CODE_PER_PHONE_HOUR || perIp >= CODE_PER_IP_HOUR) return { ok: false, error: "tooMany" };
  if (perDay >= CODE_PER_SCHOOL_DAY) return { ok: false, error: "busyDay" };

  const minutes = (await codeMinutes()).otp;
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await sdb.entryPhoneCode.updateMany({ where: { formId: form.id, phone, usedAt: null }, data: { usedAt: now } }); // a new code replaces an older one
  const row = await sdb.entryPhoneCode.create({
    data: { schoolId, formId: form.id, phone, codeHash: hashEntryCode(schoolId, form.id, phone, code), expiresAt: new Date(now.getTime() + minutes * 60_000), ip, createdAt: now },
  });
  if (await isDemoSchool(sdb)) return { ok: true, phone, minutes, demoCode: code };
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true } });
  const q = await enqueueSms(sdb, schoolId, [{ to: phone, body: codeText(code, minutes, smsLocale(setting?.defaultLocale)), refKey: `entry-code:${row.id}` }], "OTP");
  if (!q.ok) {
    await sdb.entryPhoneCode.update({ where: { id: row.id }, data: { usedAt: now } });
    return { ok: false, error: q.error === "credits" ? "credits" : "sms" };
  }
  return { ok: true, phone, minutes };
}

export type CodeCheck = { ok: true; phone: string; proof: string } | { ok: false; error: "invalid" | "phone" };

/** The newest unused code for this form and number; CODE_ATTEMPTS wrong tries and it is dead. */
export async function verifyEntryCode(sdb: SchoolDb, schoolId: number, form: EntryForm, rawPhone: string, rawCode: string, now = new Date()): Promise<CodeCheck> {
  const phone = normalizeBdPhone(rawPhone);
  if (!phone) return { ok: false, error: "phone" };
  const code = cleanCode(rawCode);
  const row = await sdb.entryPhoneCode.findFirst({ where: { formId: form.id, phone, usedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } });
  if (!row || row.attempts >= CODE_ATTEMPTS) return { ok: false, error: "invalid" };
  const a = Buffer.from(hashEntryCode(schoolId, form.id, phone, /^\d{6}$/.test(code) ? code : "x"), "hex");
  const b = Buffer.from(row.codeHash, "hex");
  if (!/^\d{6}$/.test(code) || a.length !== b.length || !timingSafeEqual(a, b)) {
    const n = row.attempts + 1;
    await sdb.entryPhoneCode.update({ where: { id: row.id }, data: { attempts: n, ...(n >= CODE_ATTEMPTS ? { usedAt: now } : {}) } });
    return { ok: false, error: "invalid" };
  }
  const taken = await sdb.entryPhoneCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
  if (taken.count !== 1) return { ok: false, error: "invalid" };
  return { ok: true, phone, proof: makePhoneProof(schoolId, phone, now) };
}
