// "Type your password again" before the super admin does something sensitive in a school (T6.15:
// a temporary password, a new admin, an admin role, a login's email/phone). The proof is a signed
// cookie for 10 minutes, only for /super and only for this super admin; someone at an open browser
// can't do those without the password.
import "server-only";
import { cookies } from "next/headers";
import { jwtVerify, SignJWT } from "jose";
import { db } from "@/lib/db";
import { verifyPassword } from "@/server/auth/password";
import { secretKey } from "@/server/auth/session-token";

export const REAUTH_COOKIE = "super_reauth";
export const REAUTH_MINUTES = 10;

export async function reauthUntil(userId: number): Promise<Date | null> {
  const token = (await cookies()).get(REAUTH_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"], audience: "super-reauth" });
    return payload.sub === String(userId) && payload.exp ? new Date(payload.exp * 1000) : null;
  } catch {
    return null;
  }
}

export const hasReauth = async (userId: number) => (await reauthUntil(userId)) !== null;

/** Checks the super admin's own password; right → the cookie for 10 minutes. */
export async function reauthenticate(userId: number, password: string): Promise<boolean> {
  const u = await db.user.findFirst({ where: { id: userId, schoolId: null, isActive: true }, select: { passwordHash: true } });
  if (!u?.passwordHash || !(await verifyPassword(password, u.passwordHash))) return false;
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(String(userId)).setAudience("super-reauth").setIssuedAt().setExpirationTime(`${REAUTH_MINUTES}m`).sign(secretKey());
  (await cookies()).set(REAUTH_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/super", maxAge: REAUTH_MINUTES * 60 });
  return true;
}
