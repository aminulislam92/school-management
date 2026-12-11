// Demo schools (T22.1). The super admin marks a school as a demo school; only then may the demo
// tools fill it on the live server (scripts/demo-target.ts), and later phases keep real SMS, e-mail
// and online payments off there and reset it at night. A school a customer pays for can't become
// one: money paid for its subscription or SMS credits, or its own domain, refuses it. Turning it on
// needs the school's code typed again. Both ways go to the school's audit log. Plain `db`: super
// admin only.
import "server-only";
import { db } from "@/lib/db";

export type DemoBlocker = "paid" | "credits" | "domain";

/** Why this school can't be a demo school (empty: it can). */
export async function demoBlockers(schoolId: number): Promise<DemoBlocker[]> {
  const [school, paid, credits] = await Promise.all([
    db.school.findUnique({ where: { id: schoolId }, select: { customDomain: true } }),
    db.subscriptionPayment.count({ where: { schoolId, amount: { gt: 0 } } }),
    db.smsCreditTransaction.count({ where: { schoolId, amount: { gt: 0 } } }),
  ]);
  const out: DemoBlocker[] = [];
  if (paid) out.push("paid");
  if (credits) out.push("credits");
  if (school?.customDomain) out.push("domain");
  return out;
}

export type SetDemoResult = { ok: true; changed: boolean } | { ok: false; error: "notFound" | "confirm" | DemoBlocker };

export async function setSchoolDemo(schoolId: number, on: boolean, confirmCode: string, actorId: number): Promise<SetDemoResult> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { code: true, isDemo: true } });
  if (!school) return { ok: false, error: "notFound" };
  if (school.isDemo === on) return { ok: true, changed: false };
  if (on) {
    if (confirmCode.trim().toLowerCase() !== school.code) return { ok: false, error: "confirm" };
    const [blocker] = await demoBlockers(schoolId);
    if (blocker) return { ok: false, error: blocker };
  }
  await db.$transaction([
    db.school.update({ where: { id: schoolId }, data: { isDemo: on } }),
    db.auditLog.create({ data: { schoolId, userId: actorId, action: "DEMO", entity: "School", entityId: String(schoolId), before: { isDemo: school.isDemo }, after: { isDemo: on } } }),
  ]);
  return { ok: true, changed: true };
}
