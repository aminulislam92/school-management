// One student's admission form as printed (ভর্তি ফরম): the school, the class / section / roll /
// group of the admission year, the student, the parents, the guardians, the addresses and every
// subject they take. /api/pdf/admission-form/[studentId] prints it.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { fileDataUri } from "@/server/storage/data-uri";
import { getStudentProfile } from "./profile";
import { enrollmentSubjects } from "./subject-list";

export async function admissionSheetData(sdb: SchoolDb, studentId: number) {
  const student = await getStudentProfile(sdb, studentId);
  if (!student) return null;
  // the current year's class (the newest enrollment; right after admission, the only one)
  const enrollment = student.enrollments.find((e) => e.isCurrent) ?? student.enrollments[0] ?? null;
  const [school, subjects] = await Promise.all([
    sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true } }),
    enrollment ? enrollmentSubjects(sdb, enrollment.id) : null,
  ]);
  const [logo, signature, photo] = await Promise.all([fileDataUri(school.logoUrl), fileDataUri(school.signatureUrl), fileDataUri(student.photoUrl)]);
  return {
    school: { nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, phone: school.phone, address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "), logo, signature },
    student,
    photo,
    enrollment,
    subjects: subjects?.list ?? [],
  };
}

export type AdmissionSheetData = NonNullable<Awaited<ReturnType<typeof admissionSheetData>>>;
