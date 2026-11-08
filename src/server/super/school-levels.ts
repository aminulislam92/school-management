// A school's levels (pre-primary, primary, secondary, higher secondary) are the super admin's
// to decide (US-0.3, T6.7) — they can be priced. Set from the school's page:
//   switched on   its default classes are made (and the default groups, if the school has
//                 none) — or, when it was on before, its old classes are opened again
//   switched off  its classes are closed (hidden in the school panel); nothing is deleted.
//                 Refused while the level has students this session: they would vanish from
//                 attendance, fees and results. Promote or TC them first.
// The school's own admin can no longer add a level, nor reopen a class of a level that is off.
import "server-only";
import type { Level } from "@prisma/client";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { defaultSession, sessionTypesFor } from "@/server/academic/session-schema";
import { LEVEL_ORDER } from "@/server/academic/class-schema";
import { addLevel } from "@/server/academic/classes";
import { forSchool } from "@/server/db/school-db";

export type LevelRow = { level: Level; on: boolean; classes: number; students: number };

/** Each level: on or off, its classes, and its students this session. */
export async function schoolLevels(schoolId: number): Promise<LevelRow[]> {
  const sdb = forSchool(schoolId);
  const [school, classes, students] = await Promise.all([
    db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { levels: true } }),
    sdb.schoolClass.groupBy({ by: ["level"], _count: { _all: true } }),
    sdb.enrollment.findMany({ where: { status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" } }, select: { class: { select: { level: true } } } }),
  ]);
  const on = school.levels as string[];
  return LEVEL_ORDER.map((level) => ({
    level,
    on: on.includes(level),
    classes: classes.find((c) => c.level === level)?._count._all ?? 0,
    students: students.filter((s) => s.class.level === level).length,
  }));
}

export type SetLevelsResult = { ok: true; added: Level[]; removed: Level[] } | { ok: false; error: "none" | "notFound" } | { ok: false; error: "hasStudents"; level: Level; students: number };

export async function setSchoolLevels(schoolId: number, wanted: readonly string[], actorId: number): Promise<SetLevelsResult> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { levels: true } });
  if (!school) return { ok: false, error: "notFound" };
  const next = LEVEL_ORDER.filter((l) => wanted.includes(l));
  if (next.length === 0) return { ok: false, error: "none" };
  const before = LEVEL_ORDER.filter((l) => (school.levels as string[]).includes(l));
  const added = next.filter((l) => !before.includes(l));
  const removed = before.filter((l) => !next.includes(l));
  if (!added.length && !removed.length) return { ok: true, added, removed };

  const rows = await schoolLevels(schoolId);
  for (const l of removed) {
    const r = rows.find((x) => x.level === l)!;
    if (r.students > 0) return { ok: false, error: "hasStudents", level: l, students: r.students };
  }

  const sdb = forSchool(schoolId);
  for (const l of added) {
    if (rows.find((x) => x.level === l)!.classes === 0) {
      await addLevel(sdb, schoolId, l, actorId); // its default classes (+ groups), and the level on the school
    } else {
      await sdb.schoolClass.updateMany({ where: { level: l }, data: { isActive: true } }); // on before: open its classes again
    }
  }
  if (removed.length) await sdb.schoolClass.updateMany({ where: { level: { in: removed } }, data: { isActive: false } });
  // A level that needs a kind of session the school never had (higher secondary → college,
  // or a college adding Play–10 → school) gets its current one, so its classes work at once.
  const kinds = await sdb.academicSession.groupBy({ by: ["type"], _count: { _all: true } });
  const now = new Date();
  for (const type of sessionTypesFor(next).filter((t) => !kinds.some((k) => k.type === t))) {
    const s = defaultSession(type, now);
    await sdb.academicSession.create({ data: { schoolId, type, name: s.name, startDate: dateOnly(s.startDate), endDate: dateOnly(s.endDate), isCurrent: true } });
  }
  await db.$transaction([
    db.school.update({ where: { id: schoolId }, data: { levels: next } }),
    db.auditLog.create({ data: { schoolId, userId: actorId, action: "LEVELS", entity: "School", entityId: String(schoolId), before: { levels: before }, after: { levels: next, added, removed } } }),
  ]);
  return { ok: true, added, removed };
}
