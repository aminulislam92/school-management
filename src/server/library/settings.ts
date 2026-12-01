// The school's library rules (T16.2), always through `sdb`. Reading gives the defaults until the
// school saves; saving is the admin's (library.settings, checked by the caller) and is logged —
// fees and fines are money.
import "server-only";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { type LibrarySettings, settingsFromRow } from "@/server/services/library";

export async function getLibrarySettings(sdb: SchoolDb): Promise<LibrarySettings> {
  return settingsFromRow(await sdb.librarySetting.findFirst());
}

export async function saveLibrarySettings(sdb: SchoolDb, schoolId: number, actorId: number, s: LibrarySettings) {
  const before = await getLibrarySettings(sdb);
  // the log reads the class limits by class name ("Six: 3, Seven: 2"), not by id
  const classes = await sdb.schoolClass.findMany({ select: { id: true, nameEn: true }, orderBy: { order: "asc" } });
  const readable = (limits: Record<string, number>) => classes.filter((c) => String(c.id) in limits).map((c) => `${c.nameEn}: ${limits[String(c.id)]}`).join(", ") || null;
  await sdb.$transaction(async (tx) => {
    await tx.librarySetting.upsert({ where: { schoolId }, create: { schoolId, ...s }, update: s });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "LibrarySetting", entityId: schoolId, before: { ...before, classLimits: readable(before.classLimits) }, after: { ...s, classLimits: readable(s.classLimits) } });
  });
}
