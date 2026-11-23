// The platform's mail server saved by the super admin (T6.13). Plain `db`: the one
// PlatformSetting row belongs to no school. The password is sealed (secret-box, SECRET_BOX_KEY)
// before it is stored, opened only to connect, never sent to the browser, never in the audit
// log (only "new" / "kept" / "none"). Read for each email with a minute's memory; saving forgets it.
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { open, seal, SecretBoxError } from "@/server/crypto/secret-box";
import { type SmtpConfig, smtpConfig, storedConfig } from "./smtp-config";
import type { SmtpInput, SmtpSecurity } from "./smtp-schema";

const select = { smtpHost: true, smtpPort: true, smtpSecurity: true, smtpUser: true, smtpPassEnc: true, smtpFrom: true, smtpFromName: true, smtpTestedAt: true, smtpTestOk: true } as const;
const KEEP_MS = 60_000;
let memo: { at: number; value: SmtpConfig | null } | null = null;

export const forgetSmtp = () => {
  memo = null;
};

/** The saved password, opened; null when none or when it can't be read (SECRET_BOX_KEY changed). */
function openPassword(sealed: string | null): { password: string | null; unreadable: boolean } {
  if (!sealed) return { password: null, unreadable: false };
  try {
    return { password: open(sealed), unreadable: false };
  } catch (e) {
    if (e instanceof SecretBoxError) return { password: null, unreadable: true };
    throw e;
  }
}

/** The server that sends now: the saved one, else .env, else none (email off). */
export async function activeSmtp(opts: { fresh?: boolean } = {}): Promise<SmtpConfig | null> {
  const now = Date.now();
  if (!opts.fresh && memo && now - memo.at < KEEP_MS) return memo.value;
  const row = await db.platformSetting.findUnique({ where: { id: 1 }, select }).catch(() => null);
  let value: SmtpConfig | null = null;
  if (row?.smtpHost) {
    const p = openPassword(row.smtpPassEnc);
    if (p.unreadable) console.warn("[email] the saved SMTP password can't be read (SECRET_BOX_KEY changed?): type it again on /super/settings");
    value = p.unreadable ? null : storedConfig(row, p.password);
  } else {
    value = smtpConfig();
  }
  memo = { at: now, value };
  return value;
}

/** For the settings page: what is saved (never the password), and which server is in use. */
export async function smtpView() {
  const row = await db.platformSetting.findUnique({ where: { id: 1 }, select });
  const p = openPassword(row?.smtpPassEnc ?? null);
  const env = smtpConfig();
  const saved = !!row?.smtpHost;
  return {
    host: row?.smtpHost ?? "",
    port: row?.smtpPort ? String(row.smtpPort) : "587",
    security: ((row?.smtpSecurity as SmtpSecurity | null) ?? "auto") as SmtpSecurity,
    user: row?.smtpUser ?? "",
    from: row?.smtpFrom ?? "",
    fromName: row?.smtpFromName ?? "",
    hasPassword: !!row?.smtpPassEnc,
    passwordUnreadable: p.unreadable,
    source: saved ? ("db" as const) : env ? ("env" as const) : ("off" as const),
    envHost: env?.host ?? null,
    testedAt: row?.smtpTestedAt ?? null,
    testOk: row?.smtpTestOk ?? null,
  };
}

const logged = (v: { host: string; port: number | null; security: string; user: string; from: string; fromName: string; password: string }) => ({
  smtpHost: v.host, smtpPort: v.port, smtpSecurity: v.security, smtpUser: v.user, smtpFrom: v.from, smtpFromName: v.fromName, smtpPassword: v.password,
});

/** Save (checked by parseSmtpForm). A blank password keeps the saved one. Refuses without a usable SECRET_BOX_KEY. */
export async function saveSmtp(input: SmtpInput, actorId: number): Promise<{ ok: true } | { ok: false; error: "key" }> {
  let sealed: string | null = null;
  if (input.password !== null) {
    try {
      sealed = seal(input.password);
    } catch (e) {
      if (e instanceof SecretBoxError) return { ok: false, error: "key" };
      throw e;
    }
  }
  const before = await db.platformSetting.findUnique({ where: { id: 1 }, select });
  const data = {
    smtpHost: input.host, smtpPort: input.port, smtpSecurity: input.security, smtpUser: input.user || null,
    smtpFrom: input.from, smtpFromName: input.fromName || null,
    ...(sealed ? { smtpPassEnc: sealed } : {}),
    // a changed server: the last test no longer says anything
    ...(before?.smtpHost !== input.host || before?.smtpPort !== input.port || before?.smtpUser !== (input.user || null) || sealed ? { smtpTestedAt: null, smtpTestOk: null } : {}),
  };
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
    await audit(tx, {
      schoolId: null, userId: actorId, action: "UPDATE", entity: "PlatformSetting", entityId: 1,
      before: logged({ host: before?.smtpHost ?? "", port: before?.smtpPort ?? null, security: before?.smtpSecurity ?? "", user: before?.smtpUser ?? "", from: before?.smtpFrom ?? "", fromName: before?.smtpFromName ?? "", password: before?.smtpPassEnc ? "saved" : "none" }),
      after: logged({ host: input.host, port: input.port, security: input.security, user: input.user, from: input.from, fromName: input.fromName, password: sealed ? "new" : before?.smtpPassEnc ? "saved" : "none" }),
    });
  });
  forgetSmtp();
  return { ok: true };
}

/** Forget the saved server (back to .env, or email off). Logged. */
export async function clearSmtp(actorId: number) {
  const before = await db.platformSetting.findUnique({ where: { id: 1 }, select });
  if (!before?.smtpHost && !before?.smtpPassEnc) return;
  const empty = { smtpHost: null, smtpPort: null, smtpSecurity: null, smtpUser: null, smtpPassEnc: null, smtpFrom: null, smtpFromName: null, smtpTestedAt: null, smtpTestOk: null };
  await db.$transaction(async (tx) => {
    await tx.platformSetting.update({ where: { id: 1 }, data: empty });
    await audit(tx, {
      schoolId: null, userId: actorId, action: "UPDATE", entity: "PlatformSetting", entityId: 1,
      before: logged({ host: before.smtpHost ?? "", port: before.smtpPort, security: before.smtpSecurity ?? "", user: before.smtpUser ?? "", from: before.smtpFrom ?? "", fromName: before.smtpFromName ?? "", password: before.smtpPassEnc ? "saved" : "none" }),
      after: logged({ host: "", port: null, security: "", user: "", from: "", fromName: "", password: "none" }),
    });
  });
  forgetSmtp();
}

export const SMTP_TESTS_PER_10_MIN = 5;

/** How many test emails this person sent in the last 10 minutes. */
export async function recentSmtpTests(userId: number, now = new Date()) {
  return db.auditLog.count({ where: { userId, entity: "SmtpTest", createdAt: { gt: new Date(now.getTime() - 10 * 60_000) } } });
}

/** Remember a test's result (on the page) and log it (who, which server, ok or why not — no password). */
export async function recordSmtpTest(userId: number, result: { ok: boolean; reason?: string; host: string | null; source: string | null }, now = new Date()) {
  await db.$transaction([
    db.platformSetting.upsert({ where: { id: 1 }, update: { smtpTestedAt: now, smtpTestOk: result.ok }, create: { id: 1, smtpTestedAt: now, smtpTestOk: result.ok } }),
    db.auditLog.create({ data: { schoolId: null, userId, action: "TEST", entity: "SmtpTest", entityId: "1", after: { ok: result.ok, reason: result.reason ?? null, host: result.host, source: result.source }, createdAt: now } }),
  ]);
}
