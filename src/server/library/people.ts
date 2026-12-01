// The library's narrow lookup (T16.0): who may borrow — a studying student (Student ID, name,
// class-section, roll, photo) or an active staff member (name, designation, photo). Nothing
// else: no profile, guardians, phone numbers, fees or marks (the librarian sees no student
// profiles). Always `sdb`; the caller checks library.manage.
import "server-only";
import { toEnglishDigits } from "@/lib/bangla";
import type { SchoolDb } from "@/server/db/school-db";

export const LOOKUP_MIN = 2;
export const LOOKUP_TAKE = 20;

export async function findBorrowers(sdb: SchoolDb, raw: string) {
  const q = toEnglishDigits(raw.trim()).slice(0, 60);
  if ([...q].length < LOOKUP_MIN) return { q, students: [], staff: [] };
  const [students, staff] = await Promise.all([
    sdb.student.findMany({
      where: { status: "ACTIVE", OR: [{ studentCode: { contains: q } }, { nameBn: { contains: raw.trim() } }, { nameEn: { contains: q } }] },
      orderBy: { studentCode: "asc" },
      take: LOOKUP_TAKE,
      select: {
        id: true, studentCode: true, nameBn: true, nameEn: true, photoUrl: true,
        enrollments: { where: { status: "ACTIVE", session: { isCurrent: true } }, take: 1, select: { roll: true, section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } } } },
      },
    }),
    sdb.staff.findMany({
      where: { isActive: true, OR: [{ nameBn: { contains: raw.trim() } }, { nameEn: { contains: q } }] },
      orderBy: { nameEn: "asc" },
      take: LOOKUP_TAKE,
      select: { id: true, nameBn: true, nameEn: true, designation: true, photoUrl: true },
    }),
  ]);
  return {
    q,
    students: students.map(({ enrollments, ...s }) => ({ ...s, enrollment: enrollments[0] ?? null })),
    staff,
  };
}

/** One member, with only what the library may see (as in the lookup). Any status: the history stays readable. */
export async function getMember(sdb: SchoolDb, h: { studentId: number } | { staffId: number }) {
  if ("studentId" in h) {
    const s = await sdb.student.findFirst({
      where: { id: h.studentId },
      select: {
        id: true, studentCode: true, nameBn: true, nameEn: true, photoUrl: true, status: true,
        enrollments: { where: { status: "ACTIVE", session: { isCurrent: true } }, take: 1, select: { roll: true, section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } } } },
      },
    });
    return s ? { kind: "student" as const, id: s.id, code: s.studentCode, nameBn: s.nameBn, nameEn: s.nameEn, photoUrl: s.photoUrl, member: s.status === "ACTIVE", enrollment: s.enrollments[0] ?? null, designation: null } : null;
  }
  const st = await sdb.staff.findFirst({ where: { id: h.staffId }, select: { id: true, nameBn: true, nameEn: true, designation: true, photoUrl: true, isActive: true } });
  return st ? { kind: "staff" as const, id: st.id, code: null, nameBn: st.nameBn, nameEn: st.nameEn, photoUrl: st.photoUrl, member: st.isActive, enrollment: null, designation: st.designation } : null;
}
