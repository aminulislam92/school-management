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
