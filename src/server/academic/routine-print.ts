// The weekly class routine for printing (a PDF from the dashboard and the routine page): a
// section's grid (the school's days × its periods, each cell the subject, teacher and room), every
// section that has a routine, or one teacher's own week (their periods in every section, by time).
// Only the current session's routines; through `sdb`.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { DAYS, type Day } from "@/server/services/routine";
import { schoolDays } from "./routine";

type Name = { nameBn: string | null; nameEn: string };
export type PrintCell = { subject: Name & { code: string }; teacher: Name | null; room: string | null } | null;
export type SectionSheet = {
  kind: "section";
  cls: { nameBn: string; nameEn: string }; section: string; shift: "MORNING" | "DAY"; session: string; classTeacher: Name | null;
  periods: { periodNo: number; start: string; end: string }[];
  cells: Record<string, PrintCell>; // "SUN:3"
};
export type TeacherSheet = {
  kind: "teacher";
  teacher: Name & { designation: string };
  byDay: Record<string, { start: string; end: string; cls: { nameBn: string; nameEn: string }; section: string; subject: (Name & { code: string }) | null; room: string | null }[]>;
};
export type RoutinePrint = { days: Day[]; sheets: (SectionSheet | TeacherSheet)[] };

const periodSelect = {
  day: true, periodNo: true, startTime: true, endTime: true, room: true,
  subject: { select: { nameBn: true, nameEn: true, code: true } },
  staff: { select: { nameBn: true, nameEn: true } },
} as const;

/** One section, or every active section with a routine (class order, then shift and name). Empty sheets are left out. */
export async function sectionSheets(sdb: SchoolDb, sectionId: number | "all"): Promise<RoutinePrint> {
  const days = await schoolDays(sdb);
  const sections = await sdb.section.findMany({
    where: { isActive: true, class: { isActive: true }, ...(sectionId === "all" ? {} : { id: sectionId }), routinePeriods: { some: { session: { isCurrent: true } } } },
    orderBy: [{ class: { order: "asc" } }, { shift: "asc" }, { name: "asc" }],
    select: {
      id: true, name: true, shift: true, class: { select: { nameBn: true, nameEn: true } },
      routinePeriods: { where: { session: { isCurrent: true } }, orderBy: [{ periodNo: "asc" }], select: { ...periodSelect, session: { select: { id: true, name: true } } } },
      classTeachers: { where: { session: { isCurrent: true } }, take: 1, select: { staff: { select: { nameBn: true, nameEn: true } } } },
    },
  });
  const sheets: SectionSheet[] = sections.map((s) => {
    const times = new Map<number, { periodNo: number; start: string; end: string }>();
    const cells: Record<string, PrintCell> = {};
    for (const p of s.routinePeriods) {
      if (!times.has(p.periodNo)) times.set(p.periodNo, { periodNo: p.periodNo, start: p.startTime, end: p.endTime });
      cells[`${p.day}:${p.periodNo}`] = p.subject ? { subject: p.subject, teacher: p.staff, room: p.room } : null;
    }
    return {
      kind: "section", cls: s.class, section: s.name, shift: s.shift, session: s.routinePeriods[0]?.session.name ?? "",
      classTeacher: s.classTeachers[0]?.staff ?? null,
      periods: [...times.values()].sort((a, b) => a.periodNo - b.periodNo), cells,
    };
  });
  return { days, sheets };
}

/** One teacher's own week: every period they teach this session, by day and time. null: not this school's staff. */
export async function teacherSheet(sdb: SchoolDb, staffId: number): Promise<RoutinePrint | null> {
  const staff = await sdb.staff.findFirst({ where: { id: staffId }, select: { nameBn: true, nameEn: true, designation: true } });
  if (!staff) return null;
  const [days, rows] = await Promise.all([
    schoolDays(sdb),
    sdb.routinePeriod.findMany({
      where: { staffId, session: { isCurrent: true } },
      orderBy: [{ startTime: "asc" }],
      select: { ...periodSelect, section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } } },
    }),
  ]);
  const byDay: TeacherSheet["byDay"] = {};
  for (const d of DAYS) byDay[d] = [];
  for (const r of rows) byDay[r.day].push({ start: r.startTime, end: r.endTime, cls: r.section.class, section: r.section.name, subject: r.subject, room: r.room });
  return { days, sheets: [{ kind: "teacher", teacher: staff, byDay }] };
}

/** For the print card: the sections that have a routine now (class order), and whether this user teaches any period. */
export async function printChoices(sdb: SchoolDb, userId: number) {
  const [sections, staff] = await Promise.all([
    sdb.section.findMany({
      where: { isActive: true, class: { isActive: true }, routinePeriods: { some: { session: { isCurrent: true } } } },
      orderBy: [{ class: { order: "asc" } }, { shift: "asc" }, { name: "asc" }],
      select: { id: true, name: true, class: { select: { nameBn: true, nameEn: true } } },
    }),
    sdb.staff.findFirst({ where: { userId, routinePeriods: { some: { session: { isCurrent: true } } } }, select: { id: true } }),
  ]);
  return { sections, teaches: !!staff };
}
