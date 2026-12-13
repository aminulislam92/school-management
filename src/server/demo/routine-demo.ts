// Development / demo school only: a made-up weekly class routine for every active section that has
// none yet, through the real rules (saveRoutine: times, this class's subjects, no teacher in two
// places at once; saveSectionTeachers for the teachers). 7 periods of 40 minutes with a 20-minute
// break after the 4th — the morning shift from 08:00, the day shift from 12:30 — on the school's
// days. Each subject of a section keeps one teacher (the assigned one, else the least busy teacher
// gets it and the assignment is saved); a section without a class teacher gets one. A teacher
// already busy at that time leaves the period without a teacher rather than clash. Sections that
// already have a routine are left alone, so running it again adds nothing.
import { forSchool } from "@/server/db/school-db";
import { routineEditor, routineSections, saveRoutine, schoolDays } from "@/server/academic/routine";
import { saveSectionTeachers } from "@/server/academic/teachers";
import { overlaps, type Cell, type Day, type PeriodTime } from "@/server/services/routine";

const PERIODS = 7;
const LENGTH = 40;
const BREAK_AFTER = 4;
const BREAK = 20;

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** The day's periods from a start time ("08:00"). */
export function demoPeriodTimes(start: string): PeriodTime[] {
  let m = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
  const out: PeriodTime[] = [];
  for (let p = 1; p <= PERIODS; p++) {
    if (p === BREAK_AFTER + 1) m += BREAK;
    out.push({ periodNo: p, start: hhmm(m), end: hhmm(m + LENGTH) });
    m += LENGTH;
  }
  return out;
}

export async function fillRoutineDemo(schoolId: number, adminId: number) {
  const sdb = forSchool(schoolId);
  const out = { sections: 0, periods: 0, skipped: 0, assigned: 0, classTeachers: 0, noTeacher: 0 };
  const days = await schoolDays(sdb);
  let teachers = await sdb.staff.findMany({ where: { isActive: true, category: "TEACHER" }, orderBy: { id: "asc" }, select: { id: true } });
  if (!teachers.length) teachers = await sdb.staff.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true } });
  const load = new Map(teachers.map((t) => [t.id, 0]));
  const leastBusy = (except: Set<number> = new Set()) => [...load.entries()].filter(([id]) => !except.has(id)).sort((a, b) => a[1] - b[1] || a[0] - b[0])[0]?.[0] ?? null;

  // what teachers already teach (routines made by hand) — a new period never clashes with it
  const booked: { day: string; start: string; end: string; staffId: number }[] = (
    await sdb.routinePeriod.findMany({ where: { session: { isCurrent: true }, staffId: { not: null } }, select: { day: true, startTime: true, endTime: true, staffId: true } })
  ).map((b) => ({ day: b.day, start: b.startTime, end: b.endTime, staffId: b.staffId! }));
  const busy = (staffId: number, day: Day, t: PeriodTime) => booked.some((b) => b.staffId === staffId && b.day === day && overlaps(b, t));
  const classTeachers = new Set((await sdb.classTeacherAssignment.findMany({ where: { session: { isCurrent: true } }, select: { staffId: true } })).map((c) => c.staffId));

  const sections = (await routineSections(sdb)).flatMap((c) => c.sections.map((s) => s.id));
  for (const sectionId of sections) {
    const ed = await routineEditor(sdb, sectionId);
    if (!ed || ed.periods.length || !ed.subjects.length) {
      out.skipped++;
      continue;
    }
    const sec = await sdb.section.findUnique({ where: { id: sectionId }, select: { shift: true } });
    const times = demoPeriodTimes(sec?.shift === "DAY" ? "12:30" : "08:00");
    // one teacher per subject in this section
    const teacherOf = new Map<number, number | null>(ed.subjects.map((s) => [s.id, ed.teacherOf[s.id] ?? null]));
    const fresh: Record<number, number | null> = {};
    // a subject's periods in the week, counted against its teacher as soon as they get it — so the
    // next subject goes to someone else and the subjects are shared out
    const perSubject = Math.ceil((days.length * times.length) / ed.subjects.length);
    for (const s of ed.subjects) {
      const had = teacherOf.get(s.id);
      if (had) {
        load.set(had, (load.get(had) ?? 0) + perSubject);
        continue;
      }
      if (!teachers.length) continue;
      const t = leastBusy();
      teacherOf.set(s.id, t);
      fresh[s.id] = t;
      if (t) load.set(t, (load.get(t) ?? 0) + perSubject);
    }
    const cells: Cell[] = [];
    for (const [di, day] of days.entries()) {
      for (const t of times) {
        const subject = ed.subjects[(t.periodNo - 1 + di * 2) % ed.subjects.length];
        let staffId = teacherOf.get(subject.id) ?? null;
        if (staffId && busy(staffId, day, t)) {
          staffId = null;
          out.noTeacher++;
        }
        if (staffId) booked.push({ day, start: t.start, end: t.end, staffId });
        cells.push({ day, periodNo: t.periodNo, subjectId: subject.id, staffId, room: null });
      }
    }
    let r = await saveRoutine(sdb, schoolId, sectionId, { times, cells }, adminId);
    if (!r.ok && r.clashes?.length) {
      const clash = new Set(r.clashes.map((c) => `${c.day}:${c.periodNo}`));
      r = await saveRoutine(sdb, schoolId, sectionId, { times, cells: cells.map((c) => (clash.has(`${c.day}:${c.periodNo}`) ? { ...c, staffId: null } : c)) }, adminId);
    }
    if (!r.ok) throw new Error(`routine of section #${sectionId}: ${r.error ?? "times"}`);
    out.sections++;
    out.periods += cells.length;

    // the assignments the routine used, and a class teacher if there is none
    const ct = await sdb.classTeacherAssignment.findFirst({ where: { sessionId: ed.session.id, sectionId }, select: { staffId: true } });
    let classTeacherId = ct?.staffId ?? null;
    if (!classTeacherId && teachers.length) {
      classTeacherId = leastBusy(classTeachers) ?? leastBusy();
      if (classTeacherId) {
        classTeachers.add(classTeacherId);
        out.classTeachers++;
      }
    }
    if (Object.keys(fresh).length || classTeacherId !== (ct?.staffId ?? null)) {
      const a = await saveSectionTeachers(sdb, schoolId, { sessionId: ed.session.id, sectionId, classTeacherId, subjectTeachers: fresh }, adminId);
      if (!a.ok) throw new Error(`teachers of section #${sectionId}: ${a.error}`);
      out.assigned += Object.values(fresh).filter(Boolean).length;
    }
  }
  return out;
}
