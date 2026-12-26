// Every demo a demo school can be filled with (T22.3), in the order they build on each other:
// students and staff first, then exams and marks, then the rest. The same functions the
// `npm run demo:*` tools run, so the super admin's buttons and the commands give the same data.
// Each one is safe to run again (it adds nothing the second time). `summary` turns a result
// into a few numbers for the page and the audit log.
import "server-only";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { toDhakaYmd } from "@/lib/dates";
import { fillAdmissionDemo } from "./admission-demo";
import { fillCertificateDemo } from "./certificate-demo";
import { fillCommitteeDemo } from "./committee-demo";
import { fillExamsDemo } from "./exams-fill";
import { fillFilesDemo } from "./files-demo";
import { fillFinanceDemo } from "./finance-demo";
import { fillLessonPlansDemo } from "./lesson-plans-demo";
import { fillLibraryDemo } from "./library-demo";
import { fillNotificationsDemo } from "./notifications-demo";
import { fillPopupsDemo } from "./popups-demo";
import { fillHolidaysDemo } from "./holidays-demo";
import { fillNoticesDemo } from "./notices-demo";
import { fillResultsDemo } from "./results-fill";
import { fillRoutineDemo } from "./routine-demo";
import { fillStaffDemo } from "./staff-demo";
import { fillStudentsDemo } from "./students-demo";
import { fillTransportDemo } from "./transport-demo";
import { fillTimeAttendanceDemo } from "./time-attendance-demo";
import { ensureDemoLogins } from "./demo-logins";
import { summary, type DemoStep, type DemoSummary } from "./demo-steps";

export { DEMO_STEPS, isDemoStep, type DemoStep, type DemoSummary } from "./demo-steps";

export type DemoContext = { schoolId: number; adminId: number; now: Date };

const RUN: Record<DemoStep, (c: DemoContext) => Promise<unknown>> = {
  students: (c) => fillStudentsDemo(c.schoolId, c.adminId),
  staff: (c) => fillStaffDemo(db, c.schoolId, { today: toDhakaYmd(c.now) }),
  committee: (c) => fillCommitteeDemo(c.schoolId, c.adminId), // the website's managing committee (the head's name from the staff)
  routine: (c) => fillRoutineDemo(c.schoolId, c.adminId), // every section's week, its subject teachers and a class teacher
  logins: (c) => ensureDemoLogins(c.schoolId),
  // every section's marks entered (none left for the Excel upload, as the command does)
  results: async (c) => {
    const r = await fillResultsDemo(forSchool(c.schoolId), c.schoolId, { id: c.adminId, roles: ["ADMIN"] }, { excelSections: 0 });
    return { sessions: r.sessions.length, marks: r.marks, skipped: r.skipped.length };
  },
  exams: (c) => fillExamsDemo(forSchool(c.schoolId), c.schoolId, c.adminId, toDhakaYmd(c.now)),
  admission: (c) => fillAdmissionDemo(forSchool(c.schoolId), c.schoolId, c.adminId, { now: c.now }),
  finance: (c) => fillFinanceDemo(c.schoolId, c.now),
  library: (c) => fillLibraryDemo(c.schoolId, toDhakaYmd(c.now)),
  transport: (c) => fillTransportDemo(c.schoolId, toDhakaYmd(c.now)),
  lessonPlans: (c) => fillLessonPlansDemo(c.schoolId, toDhakaYmd(c.now)),
  certificates: (c) => fillCertificateDemo(forSchool(c.schoolId), c.schoolId, c.adminId, c.now),
  files: (c) => fillFilesDemo(c.schoolId),
  popups: (c) => fillPopupsDemo(c.schoolId, c.now),
  holidays: (c) => fillHolidaysDemo(c.schoolId, c.adminId, c.now), // T27.5: national days, a winter break, a part day
  notices: (c) => fillNoticesDemo(c.schoolId, c.now), // published over two weeks, website, staff, families, a class, a PDF, a draft
  timeAttendance: (c) => fillTimeAttendanceDemo(c.schoolId, c.now), // T23.9
  notifications: (c) => fillNotificationsDemo(c.schoolId, c.now),
};

export async function runDemoStep(step: DemoStep, c: DemoContext): Promise<DemoSummary> {
  return summary(await RUN[step](c));
}
