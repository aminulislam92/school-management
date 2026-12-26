// T2.20: deleting a staff member added by mistake (twice, or by error). Only someone with no work on
// record: anything below that names them keeps them — the school marks them "left" instead, so no
// real history is ever lost. Deleting takes their PDS rows, documents and change requests with them
// (cascade), their login if it was never used, and sends their photo and document files to the trash.
import "server-only";
import { Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { trashMany } from "@/server/files/trash";

/** What can keep a staff member from being deleted — each, how many. */
export const STAFF_RECORDS = ["attendance", "leave", "leaveOpening", "classTeacher", "subjects", "routine", "library", "certificates", "marksTime", "machine", "loginUsed"] as const;
export type StaffRecord = (typeof STAFF_RECORDS)[number];

export async function staffRecords(sdb: SchoolDb, staffId: number): Promise<Partial<Record<StaffRecord, number>>> {
  const w = { staffId };
  const [attendance, leave, leaveOpening, classTeacher, subjects, routine, cards, dues, loans, certificates, ext, extAsk, machine, staff] = await Promise.all([
    sdb.staffAttendance.count({ where: w }),
    sdb.leaveRequest.count({ where: w }),
    sdb.leaveOpening.count({ where: w }),
    sdb.classTeacherAssignment.count({ where: w }),
    sdb.teacherSubjectAssignment.count({ where: w }),
    sdb.routinePeriod.count({ where: w }),
    sdb.libraryCard.count({ where: w }),
    sdb.libraryDue.count({ where: w }),
    sdb.bookLoan.count({ where: w }),
    sdb.certificate.count({ where: w }),
    sdb.marksExtension.count({ where: w }),
    sdb.marksExtensionRequest.count({ where: w }),
    sdb.attendanceIdentity.count({ where: w }),
    sdb.staff.findFirst({ where: { id: staffId }, select: { user: { select: { lastLoginAt: true } } } }),
  ]);
  const all: Record<StaffRecord, number> = {
    attendance, leave, leaveOpening, classTeacher, subjects, routine, library: cards + dues + loans, certificates, marksTime: ext + extAsk, machine,
    loginUsed: staff?.user?.lastLoginAt ? 1 : 0, // they signed in: what they did is theirs (marks, notices …)
  };
  return Object.fromEntries(Object.entries(all).filter(([, n]) => n > 0));
}

export type DeleteStaffResult = { ok: true; name: string } | { ok: false; error: "notFound" | "self" | "hasRecords"; records?: Partial<Record<StaffRecord, number>> };

export async function deleteStaff(sdb: SchoolDb, schoolId: number, staffId: number, actorId: number): Promise<DeleteStaffResult> {
  const s = await sdb.staff.findFirst({
    where: { id: staffId },
    select: { id: true, nameBn: true, nameEn: true, designation: true, phone: true, photoUrl: true, userId: true, documents: { select: { fileKey: true } } },
  });
  if (!s) return { ok: false, error: "notFound" };
  if (s.userId === actorId) return { ok: false, error: "self" };
  const records = await staffRecords(sdb, staffId);
  if (Object.keys(records).length) return { ok: false, error: "hasRecords", records };

  try {
    await sdb.$transaction(async (tx) => {
      await tx.staff.deleteMany({ where: { id: staffId } }); // education, training, experience, documents, change requests: cascade
      if (s.userId) await tx.user.deleteMany({ where: { id: s.userId } }); // never used: roles, resets, notifications cascade
      await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "Staff", entityId: staffId, before: { nameBn: s.nameBn, nameEn: s.nameEn, designation: s.designation, phone: s.phone, login: !!s.userId } });
    });
  } catch (e) {
    // something else still names them (a record added since the check): nothing was deleted
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") return { ok: false, error: "hasRecords", records: {} };
    throw e;
  }
  // their files, now unused: to the trash (30 days)
  const keys = [s.photoUrl, ...s.documents.map((d) => d.fileKey)].filter((k): k is string => !!k);
  if (keys.length) await trashMany(sdb, schoolId, keys, actorId).catch((e) => console.warn("[staff] files to trash failed", e));
  return { ok: true, name: s.nameBn || s.nameEn };
}
