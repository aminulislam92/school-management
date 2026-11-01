// A student's photo: cleaned (see storage/images.ts), stored under the school's
// folder with a fresh random name, and the old file removed.
// Student.photoUrl holds the storage key ("schools/12/students/7-ab12cd.jpg");
// pages turn it into a short-lived signed address with signedFileUrl().
import "server-only";
import { randomBytes } from "node:crypto";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";

export type PhotoResult = { ok: true; key: string } | { ok: false; error: "tooBig" | "notImage" | "notFound" };

export async function setStudentPhoto(sdb: SchoolDb, schoolId: number, studentId: number, upload: Buffer, actorId: number): Promise<PhotoResult> {
  // Through sdb: another school's student is simply "not found".
  const student = await sdb.student.findUnique({ where: { id: studentId }, select: { id: true, photoUrl: true } });
  if (!student) return { ok: false, error: "notFound" };

  const cleaned = await cleanImage(upload, "photo");
  if (!cleaned.ok) return cleaned;

  const store = getFileStore();
  const key = `schools/${schoolId}/students/${studentId}-${randomBytes(6).toString("hex")}.${cleaned.ext}`;
  await store.put(key, cleaned.data);
  try {
    await sdb.$transaction(async (tx) => {
      await tx.student.update({ where: { id: studentId }, data: { photoUrl: key } });
      await tx.auditLog.create({
        data: { schoolId, userId: actorId, action: "UPDATE", entity: "Student", entityId: String(studentId), before: { photoUrl: student.photoUrl }, after: { photoUrl: key } },
      });
    });
  } catch (e) {
    await store.delete(key).catch(() => {}); // the database didn't take it: don't keep the file
    throw e;
  }
  if (student.photoUrl) await store.delete(student.photoUrl).catch(() => {}); // a leftover file is harmless
  return { ok: true, key };
}

export async function removeStudentPhoto(sdb: SchoolDb, schoolId: number, studentId: number, actorId: number): Promise<boolean> {
  const student = await sdb.student.findUnique({ where: { id: studentId }, select: { photoUrl: true } });
  if (!student?.photoUrl) return false;
  await sdb.$transaction(async (tx) => {
    await tx.student.update({ where: { id: studentId }, data: { photoUrl: null } });
    await tx.auditLog.create({
      data: { schoolId, userId: actorId, action: "UPDATE", entity: "Student", entityId: String(studentId), before: { photoUrl: student.photoUrl }, after: { photoUrl: null } },
    });
  });
  await getFileStore().delete(student.photoUrl).catch(() => {});
  return true;
}
