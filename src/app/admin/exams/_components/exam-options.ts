// Sessions and classes for the exam form (server side).
import "server-only";
import type { Level } from "@prisma/client";
import { sessionTypeOf } from "@/server/academic/teachers";
import type { SchoolDb } from "@/server/db/school-db";

export async function examFormOptions(sdb: SchoolDb, bn: boolean) {
  const [sessions, classes] = await Promise.all([
    sdb.academicSession.findMany({ orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } }),
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true } }),
  ]);
  return { sessions, classes: classes.map((c) => ({ id: c.id, name: bn ? c.nameBn : c.nameEn, type: sessionTypeOf(c.level as Level) })) };
}
