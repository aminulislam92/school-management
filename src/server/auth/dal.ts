// Data Access Layer for auth: the one place that reads the login cookie.
// Every page/action that needs the user calls getCurrentUser() or requireUser().
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentSchool, getTenantHost } from "@/lib/tenant";
import { schoolHas } from "@/server/school/plan-access";
import { schoolSubscription } from "@/server/school/subscription-access";
import { featureFor } from "@/server/services/plan-features";
import type { PlanFeature } from "@/server/super/plan-schema";
import {
  SESSION_COOKIE,
  SESSION_DAYS,
  signSession,
  verifySession,
  type SessionPayload,
} from "./session-token";
import { impersonationOpen } from "./impersonation-check";
import { can, ForbiddenError, isStaff, type Permission } from "./permissions";
import { sessionFitsSite } from "./session-site";

/** Where a user lands after login. */
export function homePathFor(roles: Role[]): string {
  if (roles.includes("SUPER_ADMIN")) return "/super";
  if (isStaff(roles)) return "/admin";
  return "/portal";
}

/** T1.22: one's own profile page — where a changed password lands (no profile page: one's home). */
export function profilePathFor(roles: Role[]): string {
  if (roles.includes("SUPER_ADMIN")) return "/super/profile";
  if (!isStaff(roles)) return "/portal/profile";
  return can(roles, "profile.own") ? "/admin/my-profile" : homePathFor(roles);
}

export async function createSession(payload: SessionPayload) {
  (await cookies()).set(SESSION_COOKIE, await signSession(payload), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // T6.17: entering a school as the super admin lasts until `imp.until` (at most an hour)
    maxAge: payload.imp ? Math.max(1, payload.imp.until - Math.floor(Date.now() / 1000)) : SESSION_DAYS * 24 * 60 * 60,
    // No `domain`: the cookie stays on this exact host, so a login on one
    // school's site is never sent to another school's site.
  });
}

export async function deleteSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The verified session, only if it belongs to the site being visited. */
export const getSession = cache(async (): Promise<SessionPayload | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // Checking the token's expiry reads the clock: tell Next.js this is request-time work
  // (otherwise its prefetch check complains about `new Date()` while prerendering).
  await connection();
  const session = await verifySession(token);
  if (!session) return null;

  // Only this site's own cookie (session-site.ts, unit tested). A suspended or closed school logs
  // everyone out at once (T1.12).
  const tenant = await getTenantHost();
  if (tenant.kind === "root") return sessionFitsSite(session.sch, { kind: "root" }) ? session : null;
  const school = await getCurrentSchool();
  if (!sessionFitsSite(session.sch, { kind: "school", school: school ?? null })) return null;
  // T6.17: the super admin inside this school — only while their entry is open (ended = out at once)
  if (session.imp && !(await impersonationOpen(session.imp.log, session.imp.by, session.sch))) return null;
  return session;
});

/**
 * The logged-in user, freshly loaded from the database on each request,
 * so a deactivated user is logged out on their next click.
 */
export const getCurrentUser = cache(async () => {
  const session = await getSession();
  if (!session) return null;

  const user = await db.user.findFirst({
    where: {
      id: session.uid,
      schoolId: session.sch,
      isActive: true,
      sessionVersion: session.ver, // password changed since this cookie was made → logged out
    },
    select: {
      id: true,
      schoolId: true,
      email: true,
      phone: true,
      username: true,
      displayName: true,
      mustChangePassword: true,
      sessionVersion: true,
      roles: { select: { role: true } },
      staff: { select: { nameBn: true, nameEn: true } },
      student: { select: { nameBn: true, nameEn: true, studentCode: true } },
      guardian: { select: { name: true } },
    },
  });
  if (!user) return null;

  const { staff, student, guardian, ...rest } = user;
  return {
    ...rest,
    roles: user.roles.map((r) => r.role),
    nameBn: staff?.nameBn ?? student?.nameBn ?? guardian?.name ?? user.displayName ?? null,
    nameEn: staff?.nameEn ?? student?.nameEn ?? guardian?.name ?? user.displayName ?? user.email ?? user.username ?? "",
  };
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/**
 * Use at the top of every protected page and server action.
 * Not logged in → /login. Must change password first → /change-password.
 * Logged in but wrong role → their own home page.
 */
export async function requireUser(allowedRoles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (allowedRoles && !user.roles.some((r) => allowedRoles.includes(r))) {
    redirect(homePathFor(user.roles));
  }
  return user;
}

/**
 * For PAGES: logged in and allowed to do `permission`, else redirect
 * (to /login, or to the user's own home page).
 *   const user = await requirePermission("fee.collect");
 */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.roles, permission)) redirect(homePathFor(user.roles));
  await requireFeatureOf(user, featureFor(permission));
  return user;
}

// ── Plan modules (T6.6) ────────────────────────────────────────────────

/** Where a page or save lands when the school's plan doesn't have that module. */
export const upgradePath = (feature: PlanFeature) => `/admin/upgrade?feature=${feature}`;

/** False when the user's school's plan lacks this module. The super admin (no school) has all. */
export async function hasFeature(user: Pick<CurrentUser, "schoolId">, feature: PlanFeature | null): Promise<boolean> {
  if (!feature || user.schoolId === null) return true;
  return schoolHas(user.schoolId, feature);
}

async function requireFeatureOf(user: CurrentUser, feature: PlanFeature | null) {
  if (!(await hasFeature(user, feature))) redirect(isStaff(user.roles) ? upgradePath(feature!) : feature === "portal" ? "/portal-off" : "/portal");
}

/**
 * For ROUTE HANDLERS (files, PDFs): a 403 answer when the school's plan lacks any of these
 * modules, else null.  const off = await featureRefusal(user, "exams"); if (off) return off;
 */
export async function featureRefusal(user: Pick<CurrentUser, "schoolId">, ...features: (PlanFeature | null)[]): Promise<Response | null> {
  for (const f of features) {
    if (await hasFeature(user, f)) continue;
    const t = await getTranslations("upgrade");
    return new Response(t("notInPlanFile", { module: t(`modules.${f}`) }), { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return null;
}

/**
 * For pages and actions of a module that has no permission of its own (the routine, staff
 * attendance): logged in, and the plan has `feature`. Pages and actions with a permission
 * get this check from requirePermission / assertPermission already.
 */
export async function requireFeature(feature: PlanFeature): Promise<CurrentUser> {
  const user = await requireUser();
  await requireFeatureOf(user, feature);
  return user;
}

/** The page a refused save lands on (it explains view-only mode). */
export const VIEW_ONLY_PATH = "/admin/view-only";

/**
 * True when this user's school is in view-only mode (subscription SUSPENDED, T6.2):
 * nothing new may be saved. The super admin (no school) is never blocked.
 */
export async function isReadOnly(user: Pick<CurrentUser, "schoolId">): Promise<boolean> {
  if (user.schoolId === null) return false;
  return (await schoolSubscription(user.schoolId)).readOnly;
}

/**
 * For SERVER ACTIONS: same check, but throws instead of redirecting, so a
 * forged form post can never run the action.
 *   const user = await assertPermission("payment.void");
 * Every school action that changes something goes through here, so this is also the
 * view-only guard (T6.2): in a school whose subscription is SUSPENDED it saves nothing and
 * sends the user to /admin/view-only, which says why. Logging in, changing one's password
 * and the language don't use it, so they keep working. It also refuses a module the school's
 * plan doesn't have (T6.6) and sends the user to /admin/upgrade.
 */
export async function assertPermission(permission: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || !can(user.roles, permission)) {
    throw new ForbiddenError(permission);
  }
  await requireFeatureOf(user, featureFor(permission)); // the plan's modules (T6.6)
  if (await isReadOnly(user)) redirect(VIEW_ONLY_PATH);
  return user;
}
