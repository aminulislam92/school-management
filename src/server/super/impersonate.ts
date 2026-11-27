// The super admin enters a school as one of its admins (T6.17). On the main site: a one-time
// token (60 seconds, its id kept in Impersonation) and the school site's address; on the school's
// site (/api/impersonate): the token is used once, and a session cookie for that admin is made for
// an hour at most, carrying who really is there (`imp`). Everything done is saved as that admin
// (the owner's choice); the visit itself is only in this platform log (not the school's audit log).
// "Leave" ends it, and an ended visit's cookie stops working at once (dal.ts).
import "server-only";
import { randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { db } from "@/lib/db";
import type { SessionPayload } from "@/server/auth/session-token";
import { secretKey } from "@/server/auth/session-token";

export const IMPERSONATION_MINUTES = 60;
export const TOKEN_SECONDS = 60;
const AUDIENCE = "impersonate";

/** The admin whose account is used: an active admin who has already set their own password. */
async function pickAdmin(schoolId: number) {
  return db.user.findFirst({
    where: { schoolId, isActive: true, mustChangePassword: false, roles: { some: { role: "ADMIN" } } },
    orderBy: [{ lastLoginAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    select: { id: true },
  });
}

export type StartResult = { ok: true; token: string; code: string; customDomain: string | null } | { ok: false; error: "notFound" | "notActive" | "noAdmin" };

/** On the main site: the token for this school (the caller has checked super.manage). */
export async function startImpersonation(superId: number, schoolId: number, now = new Date()): Promise<StartResult> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { code: true, customDomain: true, status: true } });
  if (!school) return { ok: false, error: "notFound" };
  if (school.status !== "ACTIVE") return { ok: false, error: "notActive" };
  const admin = await pickAdmin(schoolId);
  if (!admin) return { ok: false, error: "noAdmin" };
  const tokenId = randomBytes(24).toString("hex");
  const row = await db.impersonation.create({ data: { superUserId: superId, schoolId, asUserId: admin.id, tokenId, expiresAt: new Date(now.getTime() + TOKEN_SECONDS * 1000), createdAt: now } });
  const token = await new SignJWT({ jti: tokenId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(row.id))
    .setAudience(AUDIENCE)
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(now.getTime() / 1000) + TOKEN_SECONDS)
    .sign(secretKey());
  return { ok: true, token, code: school.code, customDomain: school.customDomain };
}

/** On the school's site: the token once → the session for that school's admin; null = refused. */
export async function redeemImpersonation(token: string, siteSchoolId: number, now = new Date()): Promise<SessionPayload | null> {
  let id: number;
  let tokenId: string;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"], audience: AUDIENCE, currentDate: now });
    id = Number(payload.sub);
    tokenId = String(payload.jti ?? "");
  } catch {
    return null;
  }
  const row = await db.impersonation.findUnique({ where: { id }, select: { id: true, tokenId: true, schoolId: true, superUserId: true, asUserId: true, expiresAt: true, startedAt: true } });
  if (!row || row.tokenId !== tokenId || row.schoolId !== siteSchoolId || row.startedAt || row.expiresAt <= now) return null;
  const school = await db.school.findUnique({ where: { id: row.schoolId }, select: { status: true } });
  if (school?.status !== "ACTIVE") return null;
  const user = await db.user.findFirst({
    where: { id: row.asUserId, schoolId: row.schoolId, isActive: true, mustChangePassword: false, roles: { some: { role: "ADMIN" } } },
    select: { id: true, sessionVersion: true, roles: { select: { role: true } } },
  });
  const superUser = await db.user.findFirst({ where: { id: row.superUserId, schoolId: null, isActive: true, roles: { some: { role: "SUPER_ADMIN" } } }, select: { id: true } });
  if (!user || !superUser) return null;
  const until = new Date(now.getTime() + IMPERSONATION_MINUTES * 60_000);
  const taken = await db.impersonation.updateMany({ where: { id: row.id, startedAt: null }, data: { startedAt: now, until } }); // once
  if (taken.count !== 1) return null;
  return { uid: user.id, sch: row.schoolId, roles: user.roles.map((r) => r.role), ver: user.sessionVersion, imp: { by: row.superUserId, log: row.id, until: Math.floor(until.getTime() / 1000) } };
}

/** "Leave": the visit ends (its cookie stops working at once). */
export async function endImpersonation(logId: number, now = new Date()) {
  await db.impersonation.updateMany({ where: { id: logId, endedAt: null }, data: { endedAt: now } });
}

/** The platform log for a school's page: the last visits, who and as whom. */
export async function recentImpersonations(schoolId: number) {
  const rows = await db.impersonation.findMany({ where: { schoolId, startedAt: { not: null } }, orderBy: { id: "desc" }, take: 10, select: { id: true, superUserId: true, asUserId: true, startedAt: true, until: true, endedAt: true } });
  const ids = [...new Set(rows.flatMap((r) => [r.superUserId, r.asUserId]))];
  const users = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true, email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } });
  const name = (id: number) => {
    const u = users.find((x) => x.id === id);
    return u ? u.staff?.nameBn || u.staff?.nameEn || u.displayName || u.email || u.phone || `#${id}` : `#${id}`;
  };
  return rows.map((r) => ({ id: r.id, by: name(r.superUserId), as: name(r.asUserId), startedAt: r.startedAt!, endedAt: r.endedAt, until: r.until }));
}
