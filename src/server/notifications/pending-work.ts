// The bell's "waiting for you" (T14.5): what this person has to do now, counted fresh each time
// (nothing stored: it drops when the work is done). By permission (permissions.ts), the school's
// plan modules (plan-features.ts) and row limits (a class teacher's own sections); a guardian or
// a student who may see fees: each child's dues. Only non-zero rows. Always `sdb`.
import "server-only";
import type { Role } from "@prisma/client";
import { pendingStudentLeave, deciderSections } from "@/server/attendance/student-leave";
import { can, type Permission } from "@/server/auth/permissions";
import { pendingAttendance } from "@/server/dashboard";
import type { SchoolDb } from "@/server/db/school-db";
import { studentDues } from "@/server/fees/student-fees";
import { myChildren } from "@/server/portal/children";
import { portalFeesAllowed } from "@/server/portal/fees";
import { schoolFeatures } from "@/server/school/plan-access";
import { featureFor } from "@/server/services/plan-features";

export type WorkItem = { key: string; n: number; amount?: number; name?: string; link: string };

export async function pendingWork(sdb: SchoolDb, schoolId: number, user: { id: number; roles: readonly Role[] }, today: string): Promise<WorkItem[]> {
  const features = await schoolFeatures(schoolId);
  const may = (p: Permission) => can(user.roles, p) && (featureFor(p) === null || features.has(featureFor(p)!));
  const jobs: Promise<WorkItem | WorkItem[] | null>[] = [];
  const one = (key: string, link: string, count: Promise<number>) => jobs.push(count.then((n) => (n > 0 ? { key, n, link } : null)));

  if (may("leave.approve")) one("leaveRequests", "/admin/leave/requests", sdb.leaveRequest.count({ where: { status: "PENDING" } }));
  if (may("staff.manage")) one("profileRequests", "/admin/staff/requests", sdb.staffChangeRequest.count({ where: { status: "PENDING" } }));
  if (may("exam.manage")) one("marksRequests", "/admin/exams", sdb.marksExtensionRequest.count({ where: { status: "PENDING" } }));
  if (may("studentLeave.decide")) one("studentLeave", "/admin/student-leave", deciderSections(sdb, user).then((s) => pendingStudentLeave(sdb, s)));
  if (may("attendance.take")) one("attendanceToday", "/admin/attendance", pendingAttendance(sdb, user, today).then((p) => p.sections.length));
  // a free class's applications wait for the office to accept them (a paid one is accepted by its payment)
  if (may("admission.manage")) one("applications", "/admin/admission", sdb.admissionApplication.count({ where: { status: "SUBMITTED", seat: { fee: 0 } } }));
  if (may("student.write")) one("studentEntries", "/admin/students/collect", sdb.studentEntry.count({ where: { status: "PENDING" } })); // T28
  if (may("report.finance")) one("onlineNoReceipt", "/admin/fees/online", sdb.feeOnlinePayment.count({ where: { status: "VERIFIED", paymentId: null } }));

  // a guardian (or a student allowed to): each child's dues
  if ((user.roles.includes("GUARDIAN") || user.roles.includes("STUDENT")) && features.has("fees") && features.has("portal") && (await portalFeesAllowed(sdb, user.roles))) {
    jobs.push(
      myChildren(sdb, { id: user.id, roles: [...user.roles] }).then(async (kids) => {
        const rows = await Promise.all(kids.filter((k) => k.enrollmentId).map(async (k) => ({ k, d: await studentDues(sdb, k.studentId) })));
        return rows.filter((r) => Number(r.d.due) > 0).map((r) => ({ key: "feesDue", n: r.d.months.length, amount: Number(r.d.due), name: r.k.nameBn, link: "/portal/fees" }));
      }),
    );
  }
  return (await Promise.all(jobs)).flat().filter((x): x is WorkItem => x !== null);
}
