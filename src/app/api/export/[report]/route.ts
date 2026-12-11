// GET /api/export/students?classId=9&q=রহিম → an Excel file of that list;
// add &format=pdf for the same table as a PDF (US-10.2).
// A route handler (not a page) because it returns a file. Every check a page would
// do happens here too: this school's site, a logged-in user, the permission, and
// the row limits (a teacher gets only their own classes) inside the export itself.
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { featureFor } from "@/server/services/plan-features";
import type { PlanFeature } from "@/server/super/plan-schema";
import { can, type Permission } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { boardCandidatesWorkbook } from "@/server/export/board";
import { certificatesWorkbook } from "@/server/export/certificates";
import { libraryReportWorkbook } from "@/server/export/library";
import { transportRidersWorkbook } from "@/server/export/transport";
import { expensesWorkbook } from "@/server/export/expenses";
import { financeReportWorkbook } from "@/server/finance/reports";
import { admissionApplicationsWorkbook, attendanceMonthWorkbook, auditLogWorkbook, guardiansWorkbook, leaveBalancesWorkbook, leaveRegisterWorkbook, smsLogWorkbook, staffAttendanceWorkbook, staffWorkbook } from "@/server/export/lists";
import { feeCollectionWorkbook, feeDuesWorkbook, feeLateWorkbook } from "@/server/export/fees";
import { resultSheetWorkbook } from "@/server/export/results";
import { studentsWorkbook } from "@/server/export/students";
import { taPeopleWorkbook, taStaffMonthWorkbook } from "@/server/export/time-attendance";
import { plain, tableFile } from "@/server/export/respond";
import type { XlsxInput } from "@/server/export/xlsx";

// One line per report: the permission it needs and how it is built. A build returns the
// table (title, lines, columns, rows) and a file name without extension, or null when what
// was asked for isn't there (or isn't this user's to see) → 404.
type Build = (...args: Parameters<typeof studentsWorkbook>) => Promise<{ table: XlsxInput; fileName: string } | null>;
const REPORTS = {
  students: { permission: "student.read", build: studentsWorkbook },
  "fee-collection": { permission: "report.finance", build: feeCollectionWorkbook },
  "fee-dues": { permission: "report.finance", build: feeDuesWorkbook },
  "fee-late": { permission: "report.finance", build: feeLateWorkbook },
  expenses: { permission: "expense.manage", build: expensesWorkbook },
  finance: { permission: "report.finance", build: financeReportWorkbook }, // T21.6 ?kind=book|heads|rp|grants|donors&from=&to=&account=
  "result-sheet": { permission: "result.review", build: resultSheetWorkbook }, // ?batch=&list=&section= (row limits inside)
  guardians: { permission: "student.write", build: guardiansWorkbook },
  staff: { permission: "staff.manage", build: staffWorkbook },
  "attendance-month": { permission: "attendance.report", build: attendanceMonthWorkbook }, // ?section=&month= (own sections inside)
  "staff-attendance": { permission: "staff.manage", build: staffAttendanceWorkbook, feature: "attendance" },
  "leave-balances": { permission: "leave.approve", build: leaveBalancesWorkbook, feature: "attendance" }, // ?year= (T8)
  "leave-register": { permission: "leave.apply", build: leaveRegisterWorkbook, feature: "attendance" }, // ?staff=&year= (own only unless admin, inside)
  "sms-log": { permission: "sms.send", build: smsLogWorkbook },
  "audit-log": { permission: "audit.read", build: auditLogWorkbook },
  "admission-applications": { permission: "admission.manage", build: admissionApplicationsWorkbook }, // ?circular=&class=&status=&q=
  "board-candidates": { permission: "student.write", build: boardCandidatesWorkbook }, // ?exam=&year=&kind=&stage=&fee=&q=
  certificates: { permission: "certificate.print", build: certificatesWorkbook, feature: "certificates" }, // ?kind=&year=&status=&q= (T13.8)
  library: { permission: "library.manage", build: libraryReportWorkbook },
  "ta-people": { permission: "timeAttendance.setup", build: taPeopleWorkbook, feature: "timeAttendance" }, // ?who=&class=&section=&pending= (T23.3: PIN, card to fill in)
  "ta-staff-month": { permission: "timeAttendance.setup", build: taStaffMonthWorkbook, feature: "timeAttendance" }, // ?month= (T23.7: totals per staff member; &format=pdf)
  "transport-riders": { permission: "transport.manage", build: transportRidersWorkbook }, // ?route= (T17.5: the route's list for the bus) // ?kind=&scope=&cards=&from=&to= (T16.7; dues only with report.finance, inside)
} satisfies Record<string, { permission: Permission; build: Build; feature?: PlanFeature }>;

export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  const { report } = await params;
  if (!Object.hasOwn(REPORTS, report)) return plain("Not found", 404);
  const { permission, build } = REPORTS[report as keyof typeof REPORTS];

  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, permission)) return plain("Forbidden", 403);
  const off = await featureRefusal(user, featureFor(permission), "feature" in REPORTS[report as keyof typeof REPORTS] ? (REPORTS[report as keyof typeof REPORTS] as { feature: PlanFeature }).feature : null);
  if (off) return off;

  const search = new URL(request.url).searchParams;
  const query = Object.fromEntries([...new Set(search.keys())].map((k) => [k, search.get(k) ?? ""]));
  const built = await build(forSchool(school.id), school, user, query);
  if (!built) return plain("Not found", 404);
  const { table, fileName } = built;

  return tableFile(table, fileName, query.format);
}
