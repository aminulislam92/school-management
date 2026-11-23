// The studying certificate (প্রত্যয়নপত্র: studying here now) and the character certificate
// (চারিত্রিক সনদ: a student now or before), T13.5. Everything comes from the record — the
// names, parents, birth date, the current (or, for a former student, the last) class, section,
// roll, group and session — and is kept as printed. A studying certificate only for a student
// who is studying (active, with an enrollment this session).
import "server-only";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import type { AttestationInput } from "./attestation-schema";
import { issueCertificate } from "./register";

const select = {
  id: true, studentCode: true, nameBn: true, nameEn: true, fatherName: true, motherName: true, fatherNameEn: true, motherNameEn: true, dateOfBirth: true, admissionDate: true, status: true,
  enrollments: {
    orderBy: [{ session: { isCurrent: "desc" as const } }, { session: { startDate: "desc" as const } }, { id: "desc" as const }], take: 1,
    select: { roll: true, status: true, session: { select: { name: true, isCurrent: true } }, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, group: { select: { nameBn: true, nameEn: true } } },
  },
};

/** Who it is for, and whether a studying certificate can be given. Null: not this school's. */
export async function attestationStart(sdb: SchoolDb, studentId: number) {
  const s = await sdb.student.findFirst({ where: { id: studentId }, select });
  if (!s) return null;
  const e = s.enrollments[0] ?? null;
  return { student: s, enrollment: e, studying: s.status === "ACTIVE" && !!e?.session.isCurrent && e.status === "ACTIVE" };
}

export async function issueAttestation(sdb: SchoolDb, schoolId: number, studentId: number, input: AttestationInput, actorId: number, now = new Date()) {
  const start = await attestationStart(sdb, studentId);
  if (!start) return { ok: false as const, error: "notFound" as const };
  if (input.kind === "STUDYING" && !start.studying) return { ok: false as const, error: "notStudying" as const };
  const { student: s, enrollment: e } = start;
  const r = await issueCertificate(sdb, schoolId, {
    kind: input.kind, studentId, name: s.nameBn,
    data: {
      studentCode: s.studentCode, nameBn: s.nameBn, nameEn: s.nameEn, fatherName: s.fatherName, motherName: s.motherName, fatherNameEn: s.fatherNameEn, motherNameEn: s.motherNameEn,
      dateOfBirth: ymdOf(s.dateOfBirth), admissionDate: ymdOf(s.admissionDate), studying: start.studying,
      class: e ? { nameBn: e.class.nameBn, nameEn: e.class.nameEn } : null, section: e?.section.name ?? null, roll: e?.roll ?? null,
      group: e?.group ? { nameBn: e.group.nameBn, nameEn: e.group.nameEn } : null, session: e?.session.name ?? null,
      purpose: input.purpose || null, conduct: input.conduct || null,
    },
  }, actorId, now);
  return r.ok ? { ok: true as const, id: r.id, number: r.number } : { ok: false as const, error: r.error };
}
