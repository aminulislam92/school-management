// The school panel menu. Each item shows only for users with its permission.
// `ready: false` items are listed but not clickable yet ("coming soon");
// switch them to true as each page is built. Types: src/components/shell/nav-types.ts
import type { Role } from "@prisma/client";
import { filterNav, type NavGroup } from "@/components/shell/nav-types";

export const NAV: NavGroup[] = [
  {
    key: "main",
    items: [
      { key: "dashboard", href: "/admin", icon: "home", permission: null, ready: true },
      { key: "manual", href: "/admin/manual", icon: "help", permission: null, ready: true }, // the user manual (T24): each role its own book
    ],
  },
  {
    key: "daily",
    items: [
      { key: "students", href: "/admin/students", icon: "students", permission: "student.read", ready: true },
      { key: "guardians", href: "/admin/guardians", icon: "guardians", permission: "student.write", ready: true },
      { key: "attendance", href: "/admin/attendance", icon: "attendance", permission: "attendance.take", ready: true },
      { key: "leave", href: "/admin/leave", icon: "leave", permission: "leave.apply", ready: true },
      { key: "studentLeave", href: "/admin/student-leave", icon: "leave", permission: "studentLeave.decide", ready: true },
      { key: "collectFees", href: "/admin/fees/collect", icon: "fees", permission: "fee.collect", ready: true, also: ["/admin/fees/payments", "/admin/fees/online", "/admin/fees/library-dues"] },
      { key: "marks", href: "/admin/marks", icon: "marks", permission: "marks.enter", ready: true },
      { key: "lessonPlans", href: "/admin/lesson-plans", icon: "lessonPlans", permission: "lessonPlan.write", ready: true },
      { key: "homework", href: "/admin/homework", icon: "homework", permission: "lessonPlan.write", ready: true },
      { key: "library", href: "/admin/library", icon: "library", permission: "library.manage", ready: true },
      { key: "transport", href: "/admin/transport", icon: "transport", permission: "transport.manage", ready: true },
      { key: "timeAttendance", href: "/admin/time-attendance/devices", also: ["/admin/time-attendance"], icon: "attendance", permission: "timeAttendance.setup", ready: true },
      { key: "notices", href: "/admin/notices", icon: "notices", permission: "notice.manage", ready: true },
      { key: "admission", href: "/admin/admission", icon: "admission", permission: "admission.manage", ready: true },
      { key: "sms", href: "/admin/sms/send", also: ["/admin/sms"], icon: "sms", permission: "sms.send", ready: true },
    ],
  },
  {
    key: "records",
    items: [
      { key: "reports", href: "/admin/reports", icon: "reports", permission: "student.read", ready: true },
      { key: "exams", href: "/admin/exams", icon: "exams", permission: "exam.manage", ready: true, also: ["/admin/results/config", "/admin/results/process"] },
      { key: "results", href: "/admin/results", icon: "results", permission: "result.review", ready: true },
      { key: "boardExams", href: "/admin/board-exams", icon: "board", permission: "student.write", ready: true },
      { key: "certificates", href: "/admin/certificates", icon: "certificate", permission: "certificate.print", ready: true },
      { key: "financeAccounts", href: "/admin/finance/accounts", icon: "fees", permission: "report.finance", ready: true },
      { key: "financeBudget", href: "/admin/finance/budget", icon: "reports", permission: "report.finance", ready: true },
      { key: "financeBooks", href: "/admin/finance/reports", icon: "reports", permission: "report.finance", ready: true },
      { key: "financeReports", href: "/admin/fees/reports", icon: "reports", permission: "report.finance", ready: true },
      { key: "financeIncome", href: "/admin/finance/income", icon: "fees", permission: "expense.manage", ready: true, also: ["/admin/finance/grants"] },
      { key: "expenses", href: "/admin/expenses", icon: "expenses", permission: "expense.manage", ready: true },
    ],
  },
  {
    key: "setup",
    items: [
      { key: "academic", href: "/admin/academic", icon: "academic", permission: "academic.manage", ready: true },
      { key: "financeHeads", href: "/admin/finance/heads", icon: "expenses", permission: "finance.setup", ready: true },
      { key: "feeSetup", href: "/admin/fees/types", icon: "feeSetup", permission: "fee.setup", ready: true, also: ["/admin/fees/structures", "/admin/fees/discounts", "/admin/fees/invoices"] },
      { key: "staff", href: "/admin/staff", icon: "staff", permission: "staff.manage", ready: true },
      { key: "users", href: "/admin/users", icon: "users", permission: "user.manage", ready: true },
      { key: "settings", href: "/admin/settings", icon: "settings", permission: "settings.manage", ready: true },
      { key: "files", href: "/admin/files", icon: "files", permission: "file.manage", ready: true },
      { key: "auditLog", href: "/admin/audit-logs", icon: "audit", permission: "audit.read", ready: true },
      { key: "help", href: "/admin/help", icon: "help", permission: "help.request", ready: true },
    ],
  },
];

/** The school panel menu for these roles. */
export function navFor(roles: readonly Role[]): NavGroup[] {
  return filterNav(NAV, roles);
}
