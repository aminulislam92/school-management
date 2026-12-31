// What a demo school's reset (T22.5) keeps and what it wipes, and in which order. No database
// here, so the unit test can check it against the schema: every table of a school is in exactly
// one list (a new table fails the test until someone decides), and a kept table never needs a
// wiped one. Kept: the school's structure as its admin set it up (sessions, classes, groups,
// sections, subjects and their class lists, routine, fee setup, grade scales, leave types), its
// settings and website, its staff, and the platform's own records (subscription, credits,
// "enter as"). Wiped: everything the demos and visitors make. Three tables are handled on their
// own: User and its roles (only the admins stay), AuditLog (only the school's and the demo's own lines stay),
// StoredFile (after the wipe, the files nothing points at any more are deleted).
import { Prisma } from "@prisma/client";
import { CHILD_MODELS, SCHOOL_MODELS, type ModelName } from "@/server/db/tenant-scope";

export const RESET_KEEP: readonly ModelName[] = [
  "SchoolSetting", "SchoolWebsite", "SiteSlide", "CommitteeMember", "GalleryPhoto", "GalleryVideo", "Facility",
  "Subscription", "SubscriptionPayment", "SmsCreditTransaction", "Impersonation",
  "CertificateSetting", "CertificateLetterhead", "LibrarySetting", "AdmissionPaySetting", "SmsTemplate",
  "AcademicSession", "SchoolClass", "Group", "Section", "Subject", "ClassSubject", "ElectiveRule",
  "Staff", "StaffEducation", "StaffTraining", "StaffExperience", "StaffDocument",
  "ClassTeacherAssignment", "TeacherSubjectAssignment", "RoutinePeriod",
  "FeeType", "FeeStructure", "LateFeeRule", "BoardFeeRule", "GradeScale", "GradeScaleItem", "LeaveType", "DemoSchedule", "TimeAttendanceSetting", "SearchConsoleStatus",
];

export const RESET_SPECIAL: readonly ModelName[] = ["User", "UserRole", "AuditLog", "StoredFile"];

export const RESET_WIPE: readonly ModelName[] = [
  "SchoolCounter", "OtpCode", "PasswordReset", "EmailChangeCode", "Holiday",
  "Student", "Guardian", "StudentGuardian", "Enrollment", "EnrollmentSubject", "Attendance", "StudentLeave",
  "StaffChangeRequest", "StaffAttendance", "LeaveRequest", "LeaveOpening",
  "StudentDiscount", "Invoice", "InvoiceLine", "Payment", "PaymentAllocation", "FeeOnlinePayment",
  "Exam", "ExamClass", "ExamSubject", "Mark", "ResultConfig", "ResultConfigWeight", "ResultBatch", "Result", "ResultRemark", "ResultAdjustment",
  "MarksExtension", "MarksExtensionRequest", "BoardCandidate", "BoardCandidateSubject",
  "StudentEntryForm", "StudentEntry", "EntryPhoneCode", // T28, T28.9
  "AdmissionCircular", "AdmissionSeat", "AdmissionApplication", "AdmissionDocument", "AdmissionPayment",
  "Certificate", "Notice", "SmsMessage", "HelpRequest", "HelpReply", "Notification",
  "LessonPlan", "Homework", "HomeworkCheck",
  "Book", "BookCopy", "LibraryCard", "LibraryDue", "BookLoan",
  "Vehicle", "TransportRoute", "RouteStop", "TransportAssignment", "TransportNotice",
  "ScanPairing", "ScanPhone", "ScanEvent", "SitePopup",
  "Expense", "FinanceHead", "FinanceAccount", "AccountTransfer", "FinanceGrant", "OtherIncome", "FinanceBudget",
  "AttendanceDevice", "AttendancePunch", "DeviceCommand", "AttendanceIdentity", "DeviceUser", "BiometricTemplate", "DeviceTemplate",
];

type Rel = { from: ModelName; to: ModelName; fk: string; required: boolean };

/** Every foreign key in the schema: which table points at which, through which column. */
export function relations(): Rel[] {
  return Prisma.dmmf.datamodel.models.flatMap((m) =>
    m.fields
      .filter((f) => f.kind === "object" && f.relationFromFields?.length)
      .map((f) => ({ from: m.name as ModelName, to: f.type as ModelName, fk: f.relationFromFields![0], required: f.isRequired })),
  );
}

/** A school's tables (own schoolId, or through a parent) that are in no list, or in two. */
export function unplanned(): string[] {
  const all = new Set<string>([...SCHOOL_MODELS, ...Object.keys(CHILD_MODELS)]);
  const lists = [RESET_KEEP, RESET_WIPE, RESET_SPECIAL];
  const bad = [...all].filter((m) => lists.filter((l) => l.includes(m as ModelName)).length !== 1);
  const extra = lists.flat().filter((m) => !all.has(m));
  return [...bad, ...extra].sort();
}

/** Kept tables that must point at a wiped row (the wipe would fail on them). */
export function keptNeedingWiped(): string[] {
  const wiped = new Set<string>([...RESET_WIPE, "User"]);
  return relations().filter((r) => RESET_KEEP.includes(r.from) && r.required && wiped.has(r.to)).map((r) => `${r.from} → ${r.to}`);
}

/** The wiped tables in an order that deletes every row before the row it points at. */
export function wipeOrder(): ModelName[] {
  const rels = relations().filter((r) => r.from !== r.to && RESET_WIPE.includes(r.from) && RESET_WIPE.includes(r.to));
  const left = new Set<ModelName>(RESET_WIPE);
  const out: ModelName[] = [];
  while (left.size) {
    // a table nobody still to be deleted points at
    const next = [...left].filter((m) => !rels.some((r) => r.to === m && r.from !== m && left.has(r.from)));
    if (!next.length) throw new Error(`reset: tables point at each other: ${[...left].join(", ")}`);
    for (const m of next) {
      out.push(m);
      left.delete(m);
    }
  }
  return out;
}

/** Wiped tables that point at themselves (a card replacing a card): that column is cleared first. */
export function selfLinks(): { model: ModelName; fk: string }[] {
  return relations().filter((r) => r.from === r.to && RESET_WIPE.includes(r.from)).map((r) => ({ model: r.from, fk: r.fk }));
}
