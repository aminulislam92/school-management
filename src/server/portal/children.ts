// The portal's one way to get "whose data" (T5.13, US-9.1 / 9.2). Every portal page starts with
// `const p = await requirePortal()` and reads ONLY through `p.child` (and `p.sdb`):
//   GUARDIAN   their children (linked through Guardian.userId) who study here now
//   STUDENT    themselves
// The chosen child is remembered in a cookie, but only ever one of `children` (pick-child.ts).
// A page that takes an id from the address (a result, a payment) must also check that it
// belongs to `p.child` (`ownsEnrollment`) — otherwise 404, never "forbidden" (that would tell
// that the id exists).
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { hasFeature, requireUser, type CurrentUser } from "@/server/auth/dal";
import { schoolFeatures } from "@/server/school/plan-access";
import type { PlanFeature } from "@/server/super/plan-schema";
import { PORTAL_ROLES } from "@/server/auth/permissions";
import type { SchoolDb } from "@/server/db/school-db";
import { pickChild } from "./pick-child";

export const CHILD_COOKIE = "portal_child";

export type PortalChild = {
  studentId: number; studentCode: string; nameBn: string; nameEn: string; photoUrl: string | null;
  enrollmentId: number | null; sessionId: number | null; classId: number | null; sectionId: number | null; roll: number | null;
  className: { bn: string; en: string } | null; sectionName: string | null;
};

/** The students this user may see in the portal, current enrollment first. */
export async function myChildren(sdb: SchoolDb, user: Pick<CurrentUser, "id" | "roles">): Promise<PortalChild[]> {
  const isGuardian = user.roles.includes("GUARDIAN");
  const isStudent = user.roles.includes("STUDENT");
  if (!isGuardian && !isStudent) return [];
  const students = await sdb.student.findMany({
    where: {
      status: "ACTIVE",
      OR: [...(isStudent ? [{ userId: user.id }] : []), ...(isGuardian ? [{ guardians: { some: { guardian: { userId: user.id } } } }] : [])],
    },
    orderBy: [{ admissionDate: "asc" }, { id: "asc" }],
    select: {
      id: true, studentCode: true, nameBn: true, nameEn: true, photoUrl: true,
      enrollments: {
        where: { status: "ACTIVE", session: { isCurrent: true } }, orderBy: { id: "desc" }, take: 1,
        select: { id: true, sessionId: true, classId: true, sectionId: true, roll: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } } },
      },
    },
  });
  return students.map((s) => {
    const e = s.enrollments[0];
    return {
      studentId: s.id, studentCode: s.studentCode, nameBn: s.nameBn, nameEn: s.nameEn, photoUrl: s.photoUrl,
      enrollmentId: e?.id ?? null, sessionId: e?.sessionId ?? null, classId: e?.classId ?? null, sectionId: e?.sectionId ?? null, roll: e?.roll ?? null,
      className: e ? { bn: e.class.nameBn, en: e.class.nameEn } : null, sectionName: e?.section.name ?? null,
    };
  });
}

export type Portal = { user: CurrentUser; sdb: SchoolDb; school: Awaited<ReturnType<typeof getSchoolDb>>["school"]; children: PortalChild[]; child: PortalChild | null; features: ReadonlySet<PlanFeature> };

/** Start of every portal page and action. */
/**
 * Every portal page starts here. The school's plan must have the portal (else /portal-off),
 * and `module` when the page belongs to one (attendance, results …; else back to /portal).
 */
export async function requirePortal(module?: PlanFeature): Promise<Portal> {
  const user = await requireUser([...PORTAL_ROLES]);
  if (!(await hasFeature(user, "portal"))) redirect("/portal-off");
  const { school, sdb } = await getSchoolDb();
  const features = await schoolFeatures(school.id);
  if (module && !features.has(module)) redirect("/portal");
  const children = await myChildren(sdb, user);
  const child = pickChild(children, (await cookies()).get(CHILD_COOKIE)?.value);
  return { user, sdb, school, children, child, features };
}

/** Does this enrollment (from a result, an invoice, a payment) belong to the chosen child? */
export async function ownsEnrollment(p: Portal, enrollmentId: number): Promise<boolean> {
  if (!p.child) return false;
  const e = await p.sdb.enrollment.findUnique({ where: { id: enrollmentId }, select: { studentId: true } });
  return e?.studentId === p.child.studentId;
}
