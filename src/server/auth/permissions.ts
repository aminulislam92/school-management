// Who may do what. One table for the whole app, from docs/03-routes.md §8.
//
// A permission answers "may this KIND of user do this KIND of thing?".
// Which ROWS they may touch (a teacher only their own sections, a guardian only
// their own children) is checked separately, next to the data, in each feature.
import type { Role } from "@prisma/client";

export const STAFF_ROLES = [
  "ADMIN",
  "OFFICE_STAFF",
  "ACCOUNTANT",
  "TEACHER",
  "CLASS_TEACHER",
  "LIBRARIAN", // T16.0: staff, but sees no student profiles (library.manage gives a narrow lookup)
] as const satisfies readonly Role[];

export const PORTAL_ROLES = ["STUDENT", "GUARDIAN"] as const satisfies readonly Role[];

const TEACHERS = ["TEACHER", "CLASS_TEACHER"] as const;

export const PERMISSIONS = {
  // Super admin (main site only)
  "super.manage": ["SUPER_ADMIN"],

  // School setup
  "settings.manage": ["ADMIN"],
  "academic.manage": ["ADMIN"],
  "user.manage": ["ADMIN"],
  // T6.16: ask the platform for help (open even in view-only: a suspended school may need it most)
  "help.request": ["ADMIN"],
  "staff.manage": ["ADMIN"],
  // T11.5: every staff member sees their own profile (PDS) and asks the office to change parts of it
  "profile.own": [...STAFF_ROLES],

  // Students
  "student.read": ["ADMIN", "OFFICE_STAFF", "ACCOUNTANT", ...TEACHERS], // teachers: only their classes (row check); not the librarian
  "student.write": ["ADMIN", "OFFICE_STAFF"],
  "certificate.print": ["ADMIN", "OFFICE_STAFF"],
  "certificate.cancel": ["ADMIN"], // T13.1: a wrong certificate is cancelled with a reason, never deleted
  "student.promote": ["ADMIN"], // year-end promotion (US-3.6)

  // Attendance
  "attendance.take": ["ADMIN", ...TEACHERS], // teachers: only assigned sections (row check)
  "attendance.editPast": ["ADMIN"],
  "attendance.report": ["ADMIN", "CLASS_TEACHER"],

  // Staff leave (T8): every staff member applies for their own leave; the admin decides,
  // applies on someone's behalf and sees everyone's balance.
  "leave.apply": [...STAFF_ROLES],
  "leave.approve": ["ADMIN"],
  // Student leave (T8.6): a guardian applies in the portal; the class teacher (own section,
  // row check) or the admin decides and may write one for a guardian
  "studentLeave.decide": ["ADMIN", "CLASS_TEACHER"],

  // Fees and accounts
  "fee.setup": ["ADMIN"],
  "fee.collect": ["ADMIN", "ACCOUNTANT"],
  "payment.void": ["ADMIN"],
  "lateFee.waive": ["ADMIN"],
  "expense.manage": ["ADMIN", "ACCOUNTANT"],
  "finance.setup": ["ADMIN"],
  "finance.approve": ["ADMIN"], // T21.4: approves expenses over the school's limit (the head of the school) // T21: income and expense heads (later: accounts, budget)
  "report.finance": ["ADMIN", "ACCOUNTANT"],

  // Exams and results
  "exam.manage": ["ADMIN"],
  "marks.enter": ["ADMIN", ...TEACHERS], // teachers: only assigned subjects (row check)

  // T15 class plans: teachers write their own sections' subjects (row check), admins approve
  "lessonPlan.write": ["ADMIN", ...TEACHERS],
  "lessonPlan.approve": ["ADMIN"],
  "result.process": ["ADMIN"],
  "result.review": ["ADMIN", "CLASS_TEACHER"], // class teacher: own section (row check)
  "result.publish": ["ADMIN"],

  // T16 library: books, cards, lending; a narrow lookup of students (ID, name, class, roll, photo)
  // and staff (name, designation) — no profiles, fees or marks. Money stays with accounts.
  "library.manage": ["ADMIN", "LIBRARIAN"],
  "library.settings": ["ADMIN"], // T16.2: card kind and validity, fees, fines, limits (fees are money: the admin's)

  // T17 transport: vehicles, routes and stops, who rides (the transport fee itself is fee.setup)
  "transport.manage": ["ADMIN", "OFFICE_STAFF"],
  "timeAttendance.setup": ["ADMIN"], // T23.1: duty hours, late rules, ways to punch, machines

  // Communication
  "notice.manage": ["ADMIN"],
  "admission.manage": ["ADMIN", "OFFICE_STAFF"], // online admission: circulars, applications (T6.9)
  "sms.send": ["ADMIN"],

  // Oversight
  "audit.read": ["ADMIN"],
  "file.manage": ["ADMIN", "OFFICE_STAFF"], // T18.3: the file manager; each kind of file needs its own page's permission too (file-access.ts)

  // Portal (students and guardians)
  "portal.view": [...PORTAL_ROLES],
  "portal.fees": ["GUARDIAN"], // students too when the school setting allows it (checked in the page)
  "portal.leave": ["GUARDIAN"], // apply for the chosen child's leave (T8.6); a student only sees it
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** True if any of the user's roles has this permission. */
export function can(roles: readonly Role[], permission: Permission): boolean {
  const allowed: readonly Role[] = PERMISSIONS[permission];
  return roles.some((r) => allowed.includes(r));
}

/** Everything these roles may do — handy for building menus. */
export function permissionsFor(roles: readonly Role[]): Permission[] {
  return ALL_PERMISSIONS.filter((p) => can(roles, p));
}

export function isStaff(roles: readonly Role[]): boolean {
  return roles.some((r) => (STAFF_ROLES as readonly Role[]).includes(r));
}

/** Thrown by server actions when the user lacks a permission. */
export class ForbiddenError extends Error {
  constructor(public permission: Permission) {
    super(`Forbidden: missing permission "${permission}"`);
    this.name = "ForbiddenError";
  }
}
