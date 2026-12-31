// The platform's Google Search Console connection (T19.4), saved by the super admin on
// /super/search. Plain `db`: the one PlatformSetting row belongs to no school. The private key is
// sealed (secret-box, SECRET_BOX_KEY) before it is stored, opened only to sign in, never sent to
// the browser, never in the audit log (only the account's email, and "new" / "kept" / "none").
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { open, seal, SecretBoxError } from "@/server/crypto/secret-box";
import { rootDomain } from "@/server/super/custom-domain";
import { canSubmit, forgetTokens, type GoogleFailure, listSites } from "./google-api";
import { defaultProperty, type KeyError, parseProperty, parseServiceAccount, type ServiceAccount } from "./google-key";

const select = { googleSaEmail: true, googleSaKeyEnc: true, googleProperty: true, googleTestedAt: true, googleTestOk: true, googleTestError: true } as const;

export type GoogleConnection = { sa: ServiceAccount; property: string };

/** The account that submits now, or null (not set, or the key can't be opened — SECRET_BOX_KEY changed). */
export async function activeGoogle(): Promise<GoogleConnection | null> {
  const row = await db.platformSetting.findUnique({ where: { id: 1 }, select }).catch(() => null);
  if (!row?.googleSaEmail || !row.googleSaKeyEnc) return null;
  try {
    return { sa: { email: row.googleSaEmail, privateKey: open(row.googleSaKeyEnc) }, property: row.googleProperty ?? defaultProperty(rootDomain()) };
  } catch (e) {
    if (e instanceof SecretBoxError) return null;
    throw e;
  }
}

/** For the page: what is saved (never the key). */
export async function googleView() {
  const row = await db.platformSetting.findUnique({ where: { id: 1 }, select });
  let unreadable = false;
  if (row?.googleSaKeyEnc) {
    try {
      open(row.googleSaKeyEnc);
    } catch (e) {
      if (!(e instanceof SecretBoxError)) throw e;
      unreadable = true;
    }
  }
  return {
    email: row?.googleSaEmail ?? null,
    connected: !!row?.googleSaEmail && !!row.googleSaKeyEnc && !unreadable,
    unreadable,
    property: row?.googleProperty ?? "",
    defaultProperty: defaultProperty(rootDomain()),
    testedAt: row?.googleTestedAt ?? null,
    testOk: row?.googleTestOk ?? null,
    testError: (row?.googleTestError as GoogleFailure | "noAccess" | null) ?? null,
  };
}

export type SaveGoogleError = KeyError | "property" | "secretKey";

/** Save a pasted key file (blank keeps the saved one) and the property (blank = the main domain's). */
export async function saveGoogle(input: { keyFile: string; property: string }, actorId: number): Promise<{ ok: true } | { ok: false; error: SaveGoogleError }> {
  const before = await db.platformSetting.findUnique({ where: { id: 1 }, select });
  let property: string | null = null;
  if (input.property.trim()) {
    property = parseProperty(input.property);
    if (!property) return { ok: false, error: "property" };
  }
  let email = before?.googleSaEmail ?? null;
  let sealed: string | null = null;
  if (input.keyFile.trim() || !before?.googleSaKeyEnc) {
    const parsed = parseServiceAccount(input.keyFile);
    if (!parsed.ok) return parsed;
    try {
      sealed = seal(parsed.value.privateKey);
    } catch (e) {
      if (e instanceof SecretBoxError) return { ok: false, error: "secretKey" };
      throw e;
    }
    email = parsed.value.email;
  }
  const changed = !!sealed || property !== (before?.googleProperty ?? null);
  const data = {
    googleSaEmail: email,
    googleProperty: property,
    ...(sealed ? { googleSaKeyEnc: sealed } : {}),
    ...(changed ? { googleTestedAt: null, googleTestOk: null, googleTestError: null } : {}),
  };
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
    await audit(tx, {
      schoolId: null, userId: actorId, action: "UPDATE", entity: "PlatformSetting", entityId: 1,
      before: { googleAccount: before?.googleSaEmail ?? "", googleKey: before?.googleSaKeyEnc ? "saved" : "none", googleProperty: before?.googleProperty ?? "" },
      after: { googleAccount: email ?? "", googleKey: sealed ? "new" : before?.googleSaKeyEnc ? "saved" : "none", googleProperty: property ?? "" },
    });
  });
  forgetTokens();
  return { ok: true };
}

/** Forget the account: nothing is submitted any more (the schools' statuses stay). */
export async function clearGoogle(actorId: number) {
  const before = await db.platformSetting.findUnique({ where: { id: 1 }, select });
  if (!before?.googleSaEmail && !before?.googleSaKeyEnc) return;
  await db.$transaction(async (tx) => {
    await tx.platformSetting.update({ where: { id: 1 }, data: { googleSaEmail: null, googleSaKeyEnc: null, googleProperty: null, googleTestedAt: null, googleTestOk: null, googleTestError: null } });
    await audit(tx, {
      schoolId: null, userId: actorId, action: "UPDATE", entity: "PlatformSetting", entityId: 1,
      before: { googleAccount: before.googleSaEmail ?? "", googleKey: before.googleSaKeyEnc ? "saved" : "none", googleProperty: before.googleProperty ?? "" },
      after: { googleAccount: "", googleKey: "none", googleProperty: "" },
    });
  });
  forgetTokens();
}

export type GoogleTest = { ok: true; level: string } | { ok: false; error: GoogleFailure | "noAccess" | "notSet" };

/**
 * Can the account submit for the property? Asks Google for the properties it was added to:
 * the property missing = it wasn't added (or the property isn't verified); a lower level than
 * Owner / Full = notOwner. The result is kept for the page and logged.
 */
export async function testGoogle(actorId: number, f: typeof fetch = fetch, now = new Date()): Promise<GoogleTest> {
  const conn = await activeGoogle();
  if (!conn) return { ok: false, error: "notSet" };
  const sites = await listSites(conn.sa, f);
  let result: GoogleTest;
  if (!sites.ok) result = { ok: false, error: sites.error };
  else {
    const entry = sites.value.find((s) => s.siteUrl.toLowerCase() === conn.property.toLowerCase());
    result = !entry ? { ok: false, error: "noAccess" } : canSubmit(entry.permissionLevel) ? { ok: true, level: entry.permissionLevel } : { ok: false, error: "notOwner" };
  }
  await db.$transaction([
    db.platformSetting.update({ where: { id: 1 }, data: { googleTestedAt: now, googleTestOk: result.ok, googleTestError: result.ok ? null : result.error } }),
    db.auditLog.create({ data: { schoolId: null, userId: actorId, action: "TEST", entity: "GoogleTest", entityId: "1", after: { ok: result.ok, error: result.ok ? null : result.error, property: conn.property, account: conn.sa.email }, createdAt: now } }),
  ]);
  return result;
}
