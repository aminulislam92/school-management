// The weekly class routine (ADMIN edits, US-9.2 / T5.17; students and guardians read it in the
// portal). Always `sdb`. One section's routine belongs to its class's current session (school
// or college). Saving replaces the section's whole week at once, after checking:
//   times      each period ends after it starts, before the next one (services/routine.ts)
//   subjects   taught in this class; teachers: active staff of this school (another school's
//              ids aren't found through `sdb`)
//   clashes    a teacher already teaching another section at an overlapping time that day →
//              nothing is saved, the cells are shown with where the teacher is
import "server-only";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { DAYS, findClashes, timeErrors, type Cell, type Clash, type Day, type PeriodTime } from "@/server/services/routine";
import { sessionTypeOf } from "./teachers";

/** The school's days (the week without its weekly days off). */
export async function schoolDays(sdb: SchoolDb): Promise<Day[]> {
  const s = await sdb.schoolSetting.findFirst({ select: { weeklyHolidays: true } });
  const off = (s?.weeklyHolidays as string[] | undefined) ?? [];
  return DAYS.filter((d) => !off.includes(d));
}

const sectionName = (s: { name: string; class: { nameBn: string; nameEn: string } }) => `${s.class.nameEn} ${s.name}`;
const where = (s: { name: string; class: { nameBn: string; nameEn: string } }) => ({ bn: `${s.class.nameBn} ${s.name}`, en: sectionName(s) });

/** The section, the session it uses now, and what the editor offers. null: not found / no session. */
export async function routineEditor(sdb: SchoolDb, sectionId: number) {
  const section = await sdb.section.findUnique({ where: { id: sectionId }, select: { id: true, name: true, classId: true, groupId: true, class: { select: { nameBn: true, nameEn: true, level: true } } } });
  if (!section) return null;
  const session = await sdb.academicSession.findFirst({ where: { type: sessionTypeOf(section.class.level), isCurrent: true }, select: { id: true, name: true } });
  if (!session) return null;
  const [days, subjects, staff, assigned, periods] = await Promise.all([
    schoolDays(sdb),
    sdb.classSubject.findMany({
      where: { classId: section.classId, subject: { isActive: true }, ...(section.groupId ? { OR: [{ groupId: null }, { groupId: section.groupId }] } : {}) },
      orderBy: [{ sortOrder: "asc" }, { subject: { code: "asc" } }],
      select: { subject: { select: { id: true, code: true, nameBn: true, nameEn: true } } },
    }),
    sdb.staff.findMany({ where: { isActive: true }, orderBy: { nameEn: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
    sdb.teacherSubjectAssignment.findMany({ where: { sessionId: session.id, sectionId }, select: { subjectId: true, staffId: true } }),
    sdb.routinePeriod.findMany({ where: { sessionId: session.id, sectionId }, orderBy: [{ periodNo: "asc" }, { day: "asc" }], select: { day: true, periodNo: true, startTime: true, endTime: true, subjectId: true, staffId: true, room: true } }),
  ]);
  const uniq = new Map(subjects.map((s) => [s.subject.id, s.subject]));
  return { section, session, days, subjects: [...uniq.values()], staff, teacherOf: Object.fromEntries(assigned.map((a) => [a.subjectId, a.staffId])), periods };
}
export type RoutineEditor = NonNullable<Awaited<ReturnType<typeof routineEditor>>>;

export type SaveRoutineResult =
  | { ok: true; changed: boolean }
  | { ok: false; times?: Record<number, string>; clashes?: Clash[]; error?: "subject" | "staff" | "empty" | "notFound" };

export async function saveRoutine(sdb: SchoolDb, schoolId: number, sectionId: number, input: { times: PeriodTime[]; cells: Cell[] }, actorId: number): Promise<SaveRoutineResult> {
  const ed = await routineEditor(sdb, sectionId);
  if (!ed) return { ok: false, error: "notFound" };
  // only the periods that are used need a time; an empty last row is simply dropped
  const used = new Set(input.cells.map((c) => c.periodNo));
  const times = input.times.filter((t) => used.has(t.periodNo) || t.start || t.end);
  const te = timeErrors(times);
  if (Object.keys(te).length) return { ok: false, times: te };
  for (const p of used) if (!times.some((t) => t.periodNo === p)) return { ok: false, times: { [p]: "time" } };
  const subjects = new Set(ed.subjects.map((s) => s.id));
  const staff = new Set(ed.staff.map((s) => s.id));
  if (input.cells.some((c) => c.subjectId && !subjects.has(c.subjectId))) return { ok: false, error: "subject" };
  if (input.cells.some((c) => c.staffId && !staff.has(c.staffId))) return { ok: false, error: "staff" };
  const cells = input.cells.filter((c) => ed.days.includes(c.day));

  const teachers = [...new Set(cells.map((c) => c.staffId).filter((x): x is number => !!x))];
  const others = teachers.length
    ? await sdb.routinePeriod.findMany({
        where: { sessionId: ed.session.id, sectionId: { not: sectionId }, staffId: { in: teachers } },
        select: { day: true, startTime: true, endTime: true, staffId: true, section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } } },
      })
    : [];
  const clashes = findClashes(cells, times, others.map((o) => ({ day: o.day as Day, start: o.startTime, end: o.endTime, staffId: o.staffId!, where: where(o.section) })));
  if (clashes.length) return { ok: false, clashes };

  const at = new Map(times.map((t) => [t.periodNo, t]));
  const rows = cells.map((c) => ({ schoolId, sessionId: ed.session.id, sectionId, day: c.day, periodNo: c.periodNo, startTime: at.get(c.periodNo)!.start, endTime: at.get(c.periodNo)!.end, subjectId: c.subjectId, staffId: c.staffId, room: c.room }));
  const key = (r: { day: string; periodNo: number; startTime: string; endTime: string; subjectId: number | null; staffId: number | null; room: string | null }) => `${r.day}|${r.periodNo}|${r.startTime}|${r.endTime}|${r.subjectId}|${r.staffId}|${r.room ?? ""}`;
  const same = ed.periods.length === rows.length && ed.periods.map(key).sort().join() === rows.map(key).sort().join();
  if (same) return { ok: true, changed: false };
  await sdb.$transaction(async (tx) => {
    await tx.routinePeriod.deleteMany({ where: { sessionId: ed.session.id, sectionId } });
    if (rows.length) await tx.routinePeriod.createMany({ data: rows });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "Routine", entityId: `${ed.session.name} · ${sectionName(ed.section)}`,
      before: { periods: ed.periods.length }, after: { periods: rows.length, days: [...new Set(rows.map((r) => r.day))].join(" ") },
    });
  });
  return { ok: true, changed: true };
}

/** A section's week for reading (portal): periods by day, with subject and teacher names. */
export async function sectionRoutine(sdb: SchoolDb, sectionId: number, sessionId: number) {
  const [days, rows] = await Promise.all([
    schoolDays(sdb),
    sdb.routinePeriod.findMany({
      where: { sectionId, sessionId }, orderBy: [{ periodNo: "asc" }],
      select: { day: true, periodNo: true, startTime: true, endTime: true, room: true, subject: { select: { nameBn: true, nameEn: true, code: true } }, staff: { select: { nameBn: true, nameEn: true } } },
    }),
  ]);
  return { days, byDay: Object.fromEntries(days.map((d) => [d, rows.filter((r) => r.day === d)])) as Record<Day, typeof rows> };
}

/** Every active section, by class, with how many periods it has this session (the editor's list). */
export async function routineSections(sdb: SchoolDb) {
  const [classes, counts, sessions] = await Promise.all([
    sdb.schoolClass.findMany({ where: { isActive: true, sections: { some: { isActive: true } } }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true, sections: { where: { isActive: true }, orderBy: [{ shift: "asc" }, { name: "asc" }], select: { id: true, name: true } } } }),
    sdb.routinePeriod.groupBy({ by: ["sectionId"], where: { session: { isCurrent: true } }, _count: { _all: true } }),
    sdb.academicSession.findMany({ where: { isCurrent: true }, select: { type: true } }),
  ]);
  const has = new Map(counts.map((c) => [c.sectionId, c._count._all]));
  return classes
    .filter((c) => sessions.some((s) => s.type === sessionTypeOf(c.level)))
    .map((c) => ({ ...c, sections: c.sections.map((s) => ({ ...s, periods: has.get(s.id) ?? 0 })) }));
}
