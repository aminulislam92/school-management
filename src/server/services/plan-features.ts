// Which plan module each permission belongs to (US-0.3, T6.6). Pure, so it has tests.
// A school may use a module only when its current plan has it (Plan.features). Everything
// not listed is core — every plan has it: students, guardians, staff and users, academic
// setup, notices, settings, the audit log, reports of what the school already has.
// A school with no subscription at all (old data) keeps every module.
// Modules without a permission of their own are checked where they are used, with
// requireFeature: routine (academic.manage), staff attendance (staff.manage → attendance),
// ID cards (certificate.print → certificates), admit cards and seat plans (→ exams).
import type { Permission } from "@/server/auth/permissions";
import { PLAN_FEATURES, type PlanFeature } from "@/server/super/plan-schema";

export const FEATURE_OF: Partial<Record<Permission, PlanFeature>> = {
  "attendance.take": "attendance",
  "attendance.editPast": "attendance",
  "attendance.report": "attendance",
  "leave.apply": "attendance",
  "leave.approve": "attendance",
  "studentLeave.decide": "attendance",
  "fee.setup": "fees",
  "fee.collect": "fees",
  "payment.void": "fees",
  "lateFee.waive": "fees",
  "expense.manage": "fees",
  "finance.setup": "fees",
  "finance.approve": "fees", // T21: the income and expense heads go with the money module
  "report.finance": "fees",
  "exam.manage": "exams",
  "marks.enter": "exams",
  "result.process": "exams",
  "result.review": "exams",
  "result.publish": "exams",
  "sms.send": "sms",
  "portal.view": "portal",
  "portal.fees": "portal",
  "portal.leave": "portal",
  "admission.manage": "admission",
  "lessonPlan.write": "lessonplan",
  "lessonPlan.approve": "lessonplan",
  "library.manage": "library",
  "library.settings": "library",
  "transport.manage": "transport",
  "timeAttendance.setup": "timeAttendance",
};

/** The module a permission needs, or null for core. */
export const featureFor = (permission: Permission): PlanFeature | null => FEATURE_OF[permission] ?? null;

/** What a plan's stored list switches on (unknown keys ignored). null = no plan = everything. */
export function featureSet(stored: unknown): ReadonlySet<PlanFeature> {
  const list = Array.isArray(stored) ? stored : [];
  return new Set(PLAN_FEATURES.filter((f) => list.includes(f)));
}
export const ALL_FEATURES: ReadonlySet<PlanFeature> = new Set(PLAN_FEATURES);
