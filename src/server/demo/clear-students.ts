// Development only: take every student out of one school, with all that hangs on them —
// enrollments and their subjects, guardians (and their links), attendance, marks, results,
// fee bills, payments and receipts, discounts, irregular board candidates, the students' and
// guardians' logins, online admission applications and their payments — and set the Student ID
// and receipt numbers back to the start. The school's setup (classes, sections, subjects, fee
// setup, exams, staff and their users, the website, SMS logs, the audit log) stays.
//
// The app itself never deletes a student (CLAUDE.md: status LEFT, VOID); this is for emptying a
// test school before importing the demo lists again (npm run demo:clear). One transaction: all
// or nothing. Takes the plain Prisma client and the school's id.
import type { Prisma, PrismaClient } from "@prisma/client";

export type ClearCounts = Record<string, number>;

/** How much `clearStudents` would remove (nothing is changed). */
export async function countStudentData(db: PrismaClient, schoolId: number): Promise<ClearCounts> {
  const w = { schoolId };
  const [students, enrollments, guardians, attendance, marks, results, invoices, payments, applications, candidates, logins] = await Promise.all([
    db.student.count({ where: w }),
    db.enrollment.count({ where: w }),
    db.guardian.count({ where: w }),
    db.attendance.count({ where: w }),
    db.mark.count({ where: w }),
    db.result.count({ where: w }),
    db.invoice.count({ where: w }),
    db.payment.count({ where: w }),
    db.admissionApplication.count({ where: w }),
    db.boardCandidate.count({ where: w }),
    db.user.count({ where: { schoolId, staff: { is: null }, OR: [{ student: { isNot: null } }, { guardian: { isNot: null } }] } }),
  ]);
  return { students, enrollments, guardians, attendance, marks, results, invoices, payments, applications, candidates, logins };
}

export async function clearStudents(db: PrismaClient, schoolId: number): Promise<ClearCounts> {
  const before = await countStudentData(db, schoolId);
  await db.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const w = { schoolId };
      // a teacher who is also a parent keeps their login (only the guardian role goes)
      const users = await tx.user.findMany({ where: { schoolId, OR: [{ student: { isNot: null } }, { guardian: { isNot: null } }] }, select: { id: true, staff: { select: { id: true } } } });
      const userIds = users.filter((u) => !u.staff).map((u) => u.id);
      const staffParents = users.filter((u) => u.staff).map((u) => u.id);
      // online admission: payments, then applications (they may point to an admitted student)
      await tx.admissionPayment.deleteMany({ where: w });
      await tx.admissionApplication.deleteMany({ where: w });
      await tx.studentEntry.deleteMany({ where: w }); // T28 (the class forms stay)
      // board candidates
      await tx.boardCandidateSubject.deleteMany({ where: w });
      await tx.boardCandidate.deleteMany({ where: w });
      // money: online fee payments, allocations, payments (receipts), bill lines, bills, discounts
      await tx.feeOnlinePayment.deleteMany({ where: w });
      await tx.paymentAllocation.deleteMany({ where: { payment: w } });
      await tx.payment.deleteMany({ where: w });
      await tx.invoiceLine.deleteMany({ where: { invoice: w } });
      await tx.invoice.deleteMany({ where: w });
      await tx.studentDiscount.deleteMany({ where: w });
      // school work: attendance, marks, results (and the empty result runs), adjustments
      await tx.attendance.deleteMany({ where: w });
      await tx.mark.deleteMany({ where: w });
      await tx.result.deleteMany({ where: w });
      await tx.resultBatch.deleteMany({ where: w });
      await tx.resultAdjustment.deleteMany({ where: w });
      await tx.homeworkCheck.deleteMany({ where: w }); // T15.8: the teacher's ticks (the homework itself stays)
      // T16.5: students' loans (a book still out goes back on the shelf), then their library cards (T16.2)
      const out = await tx.bookLoan.findMany({ where: { ...w, studentId: { not: null }, returnedOn: null }, select: { copyId: true } });
      if (out.length) await tx.bookCopy.updateMany({ where: { id: { in: out.map((l) => l.copyId) }, status: "ON_LOAN" }, data: { status: "AVAILABLE" } });
      await tx.bookLoan.deleteMany({ where: { ...w, studentId: { not: null } } });
      await tx.libraryCard.updateMany({ where: { ...w, studentId: { not: null } }, data: { replacedById: null } });
      await tx.libraryCard.deleteMany({ where: { ...w, studentId: { not: null } } });
      await tx.transportAssignment.deleteMany({ where: w }); // T17.2: who rides (the routes stay)
      // enrollments, guardians, students
      await tx.enrollmentSubject.deleteMany({ where: w });
      await tx.enrollment.deleteMany({ where: w });
      await tx.studentGuardian.deleteMany({ where: { student: w } });
      await tx.guardian.deleteMany({ where: w });
      await tx.student.deleteMany({ where: w });
      // the students' and guardians' logins (the audit log keeps its rows, without the user)
      if (userIds.length) {
        await tx.auditLog.updateMany({ where: { userId: { in: userIds } }, data: { userId: null } });
        await tx.passwordReset.deleteMany({ where: { userId: { in: userIds } } });
        await tx.userRole.deleteMany({ where: { userId: { in: userIds } } });
        await tx.user.deleteMany({ where: { id: { in: userIds } } });
      }
      if (staffParents.length) await tx.userRole.deleteMany({ where: { userId: { in: staffParents }, role: { in: ["STUDENT", "GUARDIAN"] } } });
      await tx.otpCode.deleteMany({ where: w });
      // Student IDs and receipt numbers start again at 0001
      await tx.schoolCounter.deleteMany({ where: { schoolId, OR: [{ key: { startsWith: "student:" } }, { key: { startsWith: "receipt:" } }] } });
    },
    { timeout: 300_000, maxWait: 30_000 },
  );
  return before;
}
