// Development only (npm run demo:clear-setup): empty one test school of its staff and/or its
// subjects, to set them up again from the start. One transaction: all or nothing. Takes the
// plain Prisma client and the school's id.
//   staff     every staff member except those whose login is an ADMIN (the head teacher stays, so
//             someone can still log in), with what hangs on them: staff attendance, class-teacher
//             and subject-teacher assignments, leave applications and openings, marks-time
//             extensions and requests; their logins too. What they did stays and is credited to
//             the first admin (marks entered, attendance taken, receipts, notices…); the audit log
//             keeps its rows, without the user. A staff member who is also a guardian keeps the
//             login, with only the guardian role. Class routine periods stay, without the teacher.
//   subjects  every subject and everything built on subjects: the class subjects, students' 4th
//             and elective subjects, subject teachers, class routine periods, and — as an exam is
//             its subjects — every exam with its marks, marks-time extensions, results, result
//             rules and adjustments, irregular candidates' subject lists. Exam-fee bills stay,
//             without the exam. Students, classes, sections and groups stay.
// The app itself never deletes like this (CLAUDE.md); this is for a test school only.
import type { Prisma, PrismaClient } from "@prisma/client";

export type SetupWhat = { staff: boolean; subjects: boolean };
export type SetupCounts = Record<string, number>;

const KEEP_ROLES = ["STUDENT", "GUARDIAN"] as const;

async function staffToGo(db: PrismaClient | Prisma.TransactionClient, schoolId: number) {
  const staff = await db.staff.findMany({
    where: { schoolId },
    select: { id: true, userId: true, user: { select: { roles: { select: { role: true } }, student: { select: { id: true } }, guardian: { select: { id: true } } } } },
  });
  const isAdmin = (s: (typeof staff)[number]) => !!s.user?.roles.some((r) => r.role === "ADMIN");
  const going = staff.filter((s) => !isAdmin(s));
  const kept = staff.filter(isAdmin);
  return {
    staffIds: going.map((s) => s.id),
    // logins that go with them; one that is also a guardian or student stays (only staff roles go)
    userIds: going.filter((s) => s.userId && !s.user?.guardian && !s.user?.student).map((s) => s.userId!),
    alsoFamily: going.filter((s) => s.userId && (s.user?.guardian || s.user?.student)).map((s) => s.userId!),
    adminUserId: kept.find((s) => s.userId)?.userId ?? null,
    kept: kept.length,
  };
}

/** How much `clearSetup` would remove (nothing is changed). */
export async function countSetupData(db: PrismaClient, schoolId: number, what: SetupWhat): Promise<SetupCounts> {
  const out: SetupCounts = {};
  if (what.staff) {
    const s = await staffToGo(db, schoolId);
    out.staff = s.staffIds.length;
    out.staffLogins = s.userIds.length;
    out.staffKept = s.kept;
  }
  if (what.subjects) {
    const w = { schoolId };
    const [subjects, classSubjects, exams, marks, results] = await Promise.all([
      db.subject.count({ where: w }),
      db.classSubject.count({ where: { class: w } }),
      db.exam.count({ where: w }),
      db.mark.count({ where: w }),
      db.result.count({ where: w }),
    ]);
    Object.assign(out, { subjects, classSubjects, exams, marks, results });
  }
  return out;
}

export async function clearSetup(db: PrismaClient, schoolId: number, what: SetupWhat): Promise<SetupCounts> {
  const before = await countSetupData(db, schoolId, what);
  await db.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const w = { schoolId };
      if (what.subjects) {
        // exams and all that hangs on them
        await tx.marksExtensionRequest.deleteMany({ where: { exam: w } });
        await tx.marksExtension.deleteMany({ where: { exam: w } });
        await tx.mark.deleteMany({ where: w });
        await tx.resultRemark.deleteMany({ where: { batch: w } });
        await tx.result.deleteMany({ where: w });
        await tx.resultBatch.deleteMany({ where: w });
        await tx.resultAdjustment.deleteMany({ where: w });
        await tx.resultConfigWeight.deleteMany({ where: { resultConfig: w } });
        await tx.resultConfig.deleteMany({ where: w });
        await tx.invoice.updateMany({ where: { ...w, examId: { not: null } }, data: { examId: null } });
        await tx.examSubject.deleteMany({ where: { exam: w } });
        await tx.examClass.deleteMany({ where: { exam: w } });
        await tx.exam.deleteMany({ where: w });
        // the subjects and what points at them
        await tx.boardCandidateSubject.deleteMany({ where: { subject: w } });
        await tx.teacherSubjectAssignment.deleteMany({ where: { subject: w } });
        await tx.homeworkCheck.deleteMany({ where: { homework: { subject: w } } }); // T15.8
        await tx.homework.deleteMany({ where: { subject: w } }); // T15.7: a subject's homework goes with it (before its plans)
        await tx.lessonPlan.deleteMany({ where: { subject: w } }); // T15: a subject's class plans go with it
        await tx.routinePeriod.deleteMany({ where: { subject: w } });
        await tx.enrollment.updateMany({ where: { ...w, optionalSubjectId: { not: null } }, data: { optionalSubjectId: null } });
        await tx.enrollmentSubject.deleteMany({ where: { subject: w } });
        await tx.classSubject.deleteMany({ where: { subject: w } });
        await tx.subject.deleteMany({ where: { ...w, paperOfId: { not: null } } }); // the papers before their subject
        await tx.subject.deleteMany({ where: w });
      }
      if (what.staff) {
        const s = await staffToGo(tx, schoolId);
        if (s.staffIds.length) {
          const staffIn = { staffId: { in: s.staffIds } };
          await tx.staffAttendance.deleteMany({ where: staffIn });
          await tx.classTeacherAssignment.deleteMany({ where: staffIn });
          await tx.teacherSubjectAssignment.deleteMany({ where: staffIn });
          await tx.routinePeriod.updateMany({ where: staffIn, data: { staffId: null } });
          await tx.marksExtensionRequest.deleteMany({ where: staffIn });
          await tx.marksExtension.deleteMany({ where: staffIn });
          await tx.leaveRequest.deleteMany({ where: staffIn });
          await tx.leaveOpening.deleteMany({ where: staffIn });
          // the profile's rows (T11.1) go with the staff row too (cascade); said here so it's plain
          await tx.staffEducation.deleteMany({ where: staffIn });
          await tx.staffTraining.deleteMany({ where: staffIn });
          await tx.staffExperience.deleteMany({ where: staffIn });
          await tx.staffDocument.deleteMany({ where: staffIn });
          await tx.staffChangeRequest.deleteMany({ where: staffIn });
          await tx.staff.deleteMany({ where: { id: { in: s.staffIds } } });
        }
        if (s.userIds.length) {
          if (s.adminUserId === null) throw new Error("No admin login to keep: refusing to remove every staff login");
          const by = (field: string) => ({ where: { [field]: { in: s.userIds } }, data: { [field]: s.adminUserId } });
          await tx.attendance.updateMany(by("takenById"));
          await tx.studentDiscount.updateMany(by("approvedById"));
          await tx.payment.updateMany(by("collectedById"));
          await tx.payment.updateMany(by("voidedById"));
          await tx.expense.updateMany(by("createdById"));
          await tx.expense.updateMany(by("voidedById"));
          await tx.mark.updateMany(by("enteredById"));
          await tx.resultBatch.updateMany(by("publishedById"));
          await tx.notice.updateMany(by("createdById"));
          await tx.marksExtension.updateMany(by("createdById"));
          await tx.marksExtensionRequest.updateMany(by("decidedById"));
          await tx.resultRemark.updateMany(by("updatedById"));
          await tx.resultAdjustment.updateMany(by("createdById"));
          await tx.admissionApplication.updateMany(by("decidedById"));
          await tx.studentEntry.updateMany(by("decidedById")); // T28
          await tx.admissionPayment.updateMany(by("verifiedById"));
          await tx.admissionDocument.updateMany(by("seenById"));
          await tx.leaveRequest.updateMany(by("requestedById"));
          await tx.leaveRequest.updateMany(by("decidedById"));
          await tx.studentLeave.updateMany(by("requestedById"));
          await tx.studentLeave.updateMany(by("decidedById"));
          await tx.leaveOpening.updateMany(by("createdById"));
          await tx.staffDocument.updateMany(by("uploadedById"));
          await tx.staffChangeRequest.updateMany(by("requestedById"));
          await tx.staffChangeRequest.updateMany(by("decidedById"));
          await tx.auditLog.updateMany({ where: { userId: { in: s.userIds } }, data: { userId: null } });
          await tx.scanPairing.deleteMany({ where: { userId: { in: s.userIds } } });
          await tx.passwordReset.deleteMany({ where: { userId: { in: s.userIds } } });
          await tx.userRole.deleteMany({ where: { userId: { in: s.userIds } } });
          await tx.user.deleteMany({ where: { id: { in: s.userIds } } });
        }
        if (s.alsoFamily.length) {
          await tx.userRole.deleteMany({ where: { userId: { in: s.alsoFamily }, role: { notIn: [...KEEP_ROLES] } } });
          await tx.user.updateMany({ where: { id: { in: s.alsoFamily } }, data: { sessionVersion: { increment: 1 } } });
        }
      }
    },
    { timeout: 300_000, maxWait: 30_000 },
  );
  return before;
}
