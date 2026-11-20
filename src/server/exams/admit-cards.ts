// Admit cards and the seat plan for one exam (US-7.6, T4.12). Always called with `sdb`.
//   admit card  each studying student of the exam's classes (one student, a section or a class):
//               photo, name, roll, class, the routine (the subjects THEY sit, with dates), signatures
//   seat plan   rooms as typed → who sits where (services/seat-plan.ts), for chosen classes
// Pictures go into the PDF as data: URLs (the PDF browser fetches nothing).
import "server-only";
import { readSits } from "@/server/services/exam-rules";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { sitsSubject } from "@/server/services/marks";
import { ONLY_SELECT, onlySubjects, SITTING_WHERE } from "@/server/board/sitting";
import { seatPlan, type Room } from "@/server/services/seat-plan";
import { fileDataUri } from "@/server/storage/data-uri";

/** One PDF holds at most this many admit cards (2 per page). */
export const ADMIT_CARD_LIMIT = 400;

export type AdmitWhich = { classId: number } | { sectionId: number } | { studentId: number };

/** The exam with its classes, their sections and student counts — for the page. */
export async function admitOverview(sdb: SchoolDb, examId: number) {
  const exam = await sdb.exam.findUnique({
    where: { id: examId },
    select: {
      id: true, name: true, sessionId: true, startDate: true, endDate: true, session: { select: { name: true } },
      classes: { orderBy: { class: { order: "asc" } }, select: { class: { select: { id: true, nameBn: true, nameEn: true, sections: { orderBy: { name: "asc" }, select: { id: true, name: true } } } } } },
      subjects: { where: { inRoutine: true }, select: { classId: true, examDate: true } },
    },
  });
  if (!exam) return null;
  const counts = await sdb.enrollment.groupBy({
    by: ["sectionId"],
    where: { sessionId: exam.sessionId, classId: { in: exam.classes.map((c) => c.class.id) }, ...SITTING_WHERE },
    _count: { _all: true },
  });
  const n = (sectionId: number) => counts.find((c) => c.sectionId === sectionId)?._count._all ?? 0;
  return {
    exam: { id: exam.id, name: exam.name, session: exam.session.name, startDate: exam.startDate && ymdOf(exam.startDate), endDate: exam.endDate && ymdOf(exam.endDate) },
    classes: exam.classes.map(({ class: c }) => {
      const subs = exam.subjects.filter((s) => s.classId === c.id);
      return {
        id: c.id, nameBn: c.nameBn, nameEn: c.nameEn,
        subjects: subs.length, dated: subs.filter((s) => s.examDate).length,
        sections: c.sections.map((s) => ({ ...s, students: n(s.id) })),
        students: c.sections.reduce((t, s) => t + n(s.id), 0),
      };
    }),
  };
}
export type AdmitOverview = NonNullable<Awaited<ReturnType<typeof admitOverview>>>;

const ENROLLMENT = {
  id: true, roll: true, classId: true, groupId: true, optionalSubjectId: true,
  class: { select: { id: true, nameBn: true, nameEn: true, order: true } },
  section: { select: { name: true } },
  group: { select: { nameBn: true, nameEn: true } },
  electives: { select: { subjectId: true } },
  student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true, religion: true, photoUrl: true } },
  ...ONLY_SELECT,
} as const;

/** Everything on the admit cards, or null when the exam (or what was asked for) isn't this school's. */
export async function admitCardData(sdb: SchoolDb, examId: number, which: AdmitWhich) {
  const o = await admitOverview(sdb, examId);
  if (!o) return null;
  const classIds = o.classes.map((c) => c.id);
  const exam = await sdb.exam.findUniqueOrThrow({ where: { id: examId }, select: { sessionId: true, startTime: true, endTime: true } });
  const enrollments = await sdb.enrollment.findMany({
    where: {
      sessionId: exam.sessionId, ...SITTING_WHERE,
      // only the exam's classes, whatever was asked for
      AND: [{ classId: { in: classIds } }, "classId" in which ? { classId: which.classId } : "sectionId" in which ? { sectionId: which.sectionId } : { studentId: which.studentId }],
    },
    orderBy: [{ class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }],
    take: ADMIT_CARD_LIMIT,
    select: ENROLLMENT,
  });
  if (enrollments.length === 0) return null;
  const used = [...new Set(enrollments.map((e) => e.classId))];
  const [examSubjects, setup, school] = await Promise.all([
    sdb.examSubject.findMany({
      // T9.1: only what is in the exam routine (a subject without a written exam isn't on the card)
      where: { examId, classId: { in: used }, inRoutine: true },
      select: { classId: true, examDate: true, startTime: true, endTime: true, irregularOnly: true, sits: true, subject: { select: { id: true, code: true, nameBn: true, nameEn: true, paperOfId: true, religion: true } } },
    }),
    sdb.classSubject.findMany({ where: { classId: { in: used } }, select: { classId: true, subjectId: true, type: true, groupId: true, sortOrder: true } }),
    // sdb limits School to this school's own row.
    sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true } }),
  ]);
  const [logo, signature] = await Promise.all([fileDataUri(school.logoUrl), fileDataUri(school.signatureUrl)]);

  const cards = [];
  for (const e of enrollments) {
    const info = { groupId: e.groupId, religion: e.student.religion, electives: e.electives.map((x) => x.subjectId), optionalSubjectId: e.optionalSubjectId, only: onlySubjects(e) };
    const rows = examSubjects
      .filter((es) => es.classId === e.classId)
      .filter((es) => sitsSubject({ ...es.subject, irregularOnly: es.irregularOnly }, readSits(es.sits) ?? setup.filter((r) => r.classId === e.classId && r.subjectId === es.subject.id), info))
      .map((es) => ({
        code: es.subject.code, nameBn: es.subject.nameBn, nameEn: es.subject.nameEn, date: es.examDate && ymdOf(es.examDate),
        // T9.2: a subject's own sitting; the exam's usual one is printed once above the table
        start: es.startTime && es.endTime ? es.startTime : null, end: es.startTime && es.endTime ? es.endTime : null,
        order: Math.min(...setup.filter((r) => r.classId === e.classId && r.subjectId === es.subject.id).map((r) => r.sortOrder), 9999),
      }))
      // by date (undated last), then as in academic setup
      .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || (a.start ?? exam.startTime ?? "").localeCompare(b.start ?? exam.startTime ?? "") || a.order - b.order || a.code.localeCompare(b.code));
    cards.push({
      studentCode: e.student.studentCode, nameBn: e.student.nameBn, nameEn: e.student.nameEn,
      class: e.class, section: e.section.name, group: e.group, roll: e.roll,
      photo: await fileDataUri(e.student.photoUrl),
      routine: rows.map((r) => ({ code: r.code, nameBn: r.nameBn, nameEn: r.nameEn, date: r.date, start: r.start, end: r.end })),
    });
  }
  return {
    school: { nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "), logo, signature },
    exam: o.exam,
    sitting: exam.startTime && exam.endTime ? { start: exam.startTime, end: exam.endTime } : null,
    cards,
  };
}
export type AdmitCardData = NonNullable<Awaited<ReturnType<typeof admitCardData>>>;

/** The seat plan for the chosen classes of this exam. null = exam not found. */
export async function seatPlanData(sdb: SchoolDb, examId: number, classIds: readonly number[], rooms: readonly Room[], mix: boolean) {
  const o = await admitOverview(sdb, examId);
  if (!o) return null;
  const chosen = o.classes.filter((c) => classIds.includes(c.id));
  const exam = await sdb.exam.findUniqueOrThrow({ where: { id: examId }, select: { sessionId: true } });
  const enrollments = chosen.length
    ? await sdb.enrollment.findMany({
        where: { sessionId: exam.sessionId, classId: { in: chosen.map((c) => c.id) }, ...SITTING_WHERE },
        select: { id: true, roll: true, classId: true, section: { select: { name: true } }, student: { select: { studentCode: true, nameBn: true, nameEn: true } } },
      })
    : [];
  const plan = seatPlan(
    enrollments.map((e) => ({ id: e.id, classKey: e.classId, section: e.section.name, roll: e.roll, studentCode: e.student.studentCode, nameBn: e.student.nameBn, nameEn: e.student.nameEn })),
    rooms,
    mix,
    chosen.map((c) => c.id),
  );
  const school = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true } });
  return { school, exam: o.exam, classes: chosen.map((c) => ({ id: c.id, nameBn: c.nameBn, nameEn: c.nameEn })), rooms, mix, ...plan };
}
export type SeatPlanData = NonNullable<Awaited<ReturnType<typeof seatPlanData>>>;
