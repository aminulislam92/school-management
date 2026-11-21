// A teacher's or staff member's certificate (T13.6), from their profile: names, parents, birth
// date, designation, employment type, a teacher's main subject, the MPO index, the joining date —
// and for an experience certificate the length of service (to the last working day, or today).
// A service certificate only for someone working now (active). Kept as printed; always `sdb`.
import "server-only";
import { toDhakaYmd, ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { span } from "@/server/services/staff-service";
import { issueCertificate } from "./register";
import type { StaffCertificateInput } from "./staff-certificate-schema";

const select = {
  id: true, nameBn: true, nameEn: true, fatherName: true, motherName: true, dateOfBirth: true, designation: true, category: true, isActive: true,
  joiningDate: true, employmentType: true, indexNo: true, mpo: true, mainSubject: { select: { nameBn: true, nameEn: true } },
} as const;

export async function staffCertificateStart(sdb: SchoolDb, staffId: number) {
  const s = await sdb.staff.findFirst({ where: { id: staffId }, select });
  if (!s) return null;
  const certificates = await sdb.certificate.findMany({ where: { staffId }, orderBy: { id: "desc" }, take: 20, select: { id: true, kind: true, number: true, status: true, issuedAt: true } });
  return { staff: s, certificates };
}

export async function issueStaffCertificate(sdb: SchoolDb, schoolId: number, staffId: number, input: StaffCertificateInput, actorId: number, now = new Date()) {
  const s = await sdb.staff.findFirst({ where: { id: staffId }, select });
  if (!s) return { ok: false as const, error: "notFound" as const };
  if (!s.joiningDate) return { ok: false as const, error: "noJoining" as const };
  const today = toDhakaYmd(now);
  const joined = ymdOf(s.joiningDate);
  // working now: counted to today (a last day is not taken); someone who left: the office gives
  // their last working day, and only an experience certificate is possible
  const working = s.isActive;
  const until = working ? null : input.until;
  if (input.kind === "STAFF_SERVICE" && !working) return { ok: false as const, error: "notWorking" as const };
  if (!working && !until) return { ok: false as const, error: "untilNeeded" as const };
  if (until && (until > today || until < joined)) return { ok: false as const, error: "until" as const };
  const length = span(joined, until ?? today);
  const r = await issueCertificate(sdb, schoolId, {
    kind: input.kind, staffId, name: s.nameBn ?? s.nameEn,
    data: {
      nameBn: s.nameBn, nameEn: s.nameEn, fatherName: s.fatherName, motherName: s.motherName, dateOfBirth: s.dateOfBirth ? ymdOf(s.dateOfBirth) : null,
      designation: s.designation, teacher: s.category === "TEACHER", employmentType: s.employmentType, indexNo: s.mpo ? s.indexNo : null,
      mainSubject: s.category === "TEACHER" && s.mainSubject ? { nameBn: s.mainSubject.nameBn, nameEn: s.mainSubject.nameEn } : null,
      joiningDate: joined, until, working, years: length?.years ?? 0, months: length?.months ?? 0,
      purpose: input.purpose || null, conduct: input.conduct || null,
    },
  }, actorId, now);
  return r.ok ? { ok: true as const, id: r.id, number: r.number } : { ok: false as const, error: r.error };
}
