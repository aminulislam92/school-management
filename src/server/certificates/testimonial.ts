// The testimonial (প্রশংসাপত্র, T13.4): a student who passed a board exam (SSC, HSC, Dakhil,
// Alim) from this school. The office types the exam's facts; the form starts from what the
// school knows: the student's latest class and group, the school's board, and — for an irregular
// candidate on the board list — the registration number, session, year and GPA. Saving writes
// it to the register (what it will print, kept as it was); printing is the register's PDF.
import "server-only";
import { toDhakaYmd, ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { EDUCATION_BOARDS } from "@/server/school-defaults";
import { issueCertificate } from "./register";
import type { TestimonialExam, TestimonialInput } from "./testimonial-schema";

/** Who it is for, and the form's starting values. Null: not this school's student. */
export async function testimonialStart(sdb: SchoolDb, studentId: number, now = new Date()) {
  const s = await sdb.student.findFirst({
    where: { id: studentId },
    select: {
      id: true, studentCode: true, nameBn: true, nameEn: true, status: true,
      enrollments: {
        orderBy: [{ session: { startDate: "desc" } }, { id: "desc" }], take: 1,
        select: { roll: true, session: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true, level: true } }, group: { select: { nameBn: true } }, boardCandidate: { select: { exam: true, examYear: true, regNo: true, regSession: true, boardGpa: true } } },
      },
    },
  });
  if (!s) return null;
  const e = s.enrollments[0];
  const school = await sdb.school.findFirstOrThrow({ select: { board: true } });
  const bc = e?.boardCandidate;
  const exam: TestimonialExam = bc?.exam ?? (e?.class.level === "HIGHER_SECONDARY" ? "HSC" : "SSC");
  const board = (EDUCATION_BOARDS as readonly string[]).includes(school.board ?? "") ? school.board! : "";
  return {
    student: { id: s.id, studentCode: s.studentCode, nameBn: s.nameBn, nameEn: s.nameEn, status: s.status, class: e?.class ?? null, session: e?.session.name ?? null },
    initial: {
      exam, year: String(bc?.examYear ?? Number(toDhakaYmd(now).slice(0, 4))), board, roll: "", regNo: bc?.regNo ?? "", session: bc?.regSession ?? "",
      group: e?.group?.nameBn ?? "", gpa: bc?.boardGpa ? bc.boardGpa.toFixed(2) : "", conduct: "",
    },
  };
}

/** Write it to the register; returns its id (to print). */
export async function issueTestimonial(sdb: SchoolDb, schoolId: number, studentId: number, input: TestimonialInput, actorId: number, now = new Date()) {
  const s = await sdb.student.findFirst({
    where: { id: studentId },
    select: { studentCode: true, nameBn: true, nameEn: true, fatherName: true, motherName: true, fatherNameEn: true, motherNameEn: true, dateOfBirth: true },
  });
  if (!s) return { ok: false as const, error: "notFound" as const };
  const r = await issueCertificate(sdb, schoolId, {
    kind: "TESTIMONIAL", studentId, name: s.nameBn,
    data: {
      studentCode: s.studentCode, nameBn: s.nameBn, nameEn: s.nameEn, fatherName: s.fatherName, motherName: s.motherName, fatherNameEn: s.fatherNameEn, motherNameEn: s.motherNameEn,
      dateOfBirth: ymdOf(s.dateOfBirth), exam: input.exam, year: input.year, board: input.board, roll: input.roll, regNo: input.regNo, session: input.session,
      group: input.group, gpa: input.gpa, conduct: input.conduct || null,
    },
  }, actorId, now);
  return r.ok ? { ok: true as const, id: r.id, number: r.number } : { ok: false as const, error: r.error };
}
