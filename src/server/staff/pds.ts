// The staff member's Personal Data Sheet (PDS, T11.4) as a printed A4 form: the school's head, the
// photo, who they are, the job, exams passed, trainings, earlier jobs, what they teach this
// session, the salary account (its last 4 digits only: a printed page travels), and the
// signatures. The office prints anyone's (staff.manage); a staff member their own (T11.5).
import "server-only";
import { toDhakaYmd } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { teachingOf } from "@/server/academic/teachers";
import { fileDataUri } from "@/server/storage/data-uri";
import { getProfile, profileSummary } from "./profile";

export async function pdsData(sdb: SchoolDb, staffId: number, now = new Date()) {
  const p = await getProfile(sdb, staffId);
  if (!p) return null;
  // sdb limits School to this school's own row
  const school = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true } });
  const [logo, photo, signature, teaching] = await Promise.all([fileDataUri(school.logoUrl), fileDataUri(p.photoUrl), fileDataUri(school.signatureUrl), teachingOf(sdb, staffId)]);
  return {
    school: { nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, phone: school.phone, address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "), logo, signature },
    p,
    photo,
    summary: profileSummary(p, toDhakaYmd(now)),
    teaching,
  };
}
export type PdsData = NonNullable<Awaited<ReturnType<typeof pdsData>>>;
