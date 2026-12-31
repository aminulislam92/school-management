// A person's photo (student or staff): cleaned (see storage/images.ts), stored under
// the school's folder with a fresh random name, and the old file removed.
// `photoUrl` holds the storage key ("schools/12/students/7-ab12cd.jpg");
// pages turn it into a short-lived signed address with signedFileUrl().
import "server-only";
import { randomBytes } from "node:crypto";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";

export type PhotoResult = { ok: true; key: string } | { ok: false; error: "tooBig" | "notImage" | "notFound" };
export type PhotoOwner = "student" | "staff";

const FOLDER: Record<PhotoOwner, string> = { student: "students", staff: "staff" };
const ENTITY: Record<PhotoOwner, string> = { student: "Student", staff: "Staff" };

// Through sdb: another school's student/staff is simply "not found".
function current(sdb: SchoolDb, owner: PhotoOwner, id: number) {
  const args = { where: { id }, select: { photoUrl: true } } as const;
  return owner === "student" ? sdb.student.findUnique(args) : sdb.staff.findUnique(args);
}

async function save(tx: Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0], owner: PhotoOwner, id: number, photoUrl: string | null) {
  if (owner === "student") await tx.student.update({ where: { id }, data: { photoUrl } });
  else await tx.staff.update({ where: { id }, data: { photoUrl } });
}

export async function setPhoto(sdb: SchoolDb, schoolId: number, owner: PhotoOwner, id: number, upload: Buffer, actorId: number): Promise<PhotoResult> {
  const row = await current(sdb, owner, id);
  if (!row) return { ok: false, error: "notFound" };

  const cleaned = await cleanImage(upload, "photo");
  if (!cleaned.ok) return cleaned;

  const store = getFileStore();
  const key = `schools/${schoolId}/${FOLDER[owner]}/${id}-${randomBytes(6).toString("hex")}.${cleaned.ext}`;
  await store.put(key, cleaned.data);
  try {
    await sdb.$transaction(async (tx) => {
      await save(tx, owner, id, key);
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: ENTITY[owner], entityId: id, before: { photoUrl: row.photoUrl }, after: { photoUrl: key } });
    });
  } catch (e) {
    await store.delete(key).catch(() => {}); // the database didn't take it: don't keep the file
    throw e;
  }
  if (row.photoUrl) await store.delete(row.photoUrl).catch(() => {}); // a leftover file is harmless
  return { ok: true, key };
}

export async function removePhoto(sdb: SchoolDb, schoolId: number, owner: PhotoOwner, id: number, actorId: number): Promise<boolean> {
  const row = await current(sdb, owner, id);
  if (!row?.photoUrl) return false;
  await sdb.$transaction(async (tx) => {
    await save(tx, owner, id, null);
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: ENTITY[owner], entityId: id, before: { photoUrl: row.photoUrl }, after: { photoUrl: null } });
  });
  await getFileStore().delete(row.photoUrl).catch(() => {});
  return true;
}

/** The photo of the application a student was admitted from, copied to the student (no log: part of the admission). */
export async function photoFromApplication(sdb: SchoolDb, schoolId: number, applicationId: number, studentId: number): Promise<boolean> {
  const app = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: { photoKey: true } });
  return app?.photoKey ? copyToStudent(sdb, schoolId, app.photoKey, studentId) : false;
}

/** The same for a student approved from what the family filled in (T28). */
export async function photoFromEntry(sdb: SchoolDb, schoolId: number, entryId: number, studentId: number): Promise<boolean> {
  const entry = await sdb.studentEntry.findUnique({ where: { id: entryId }, select: { photoKey: true } });
  return entry?.photoKey ? copyToStudent(sdb, schoolId, entry.photoKey, studentId) : false;
}

async function copyToStudent(sdb: SchoolDb, schoolId: number, from: string, studentId: number): Promise<boolean> {
  const store = getFileStore();
  const body = await store.get(from);
  if (!body) return false;
  const key = `schools/${schoolId}/students/${studentId}-${randomBytes(6).toString("hex")}.${from.slice(from.lastIndexOf(".") + 1)}`;
  await store.put(key, body);
  const done = await sdb.student.updateMany({ where: { id: studentId, photoUrl: null }, data: { photoUrl: key } });
  if (done.count === 0) await store.delete(key).catch(() => {}); // a photo was put in meanwhile: keep that one
  return done.count === 1;
}

// The student versions (used since T2.4).
export const setStudentPhoto = (sdb: SchoolDb, schoolId: number, studentId: number, upload: Buffer, actorId: number) => setPhoto(sdb, schoolId, "student", studentId, upload, actorId);
export const removeStudentPhoto = (sdb: SchoolDb, schoolId: number, studentId: number, actorId: number) => removePhoto(sdb, schoolId, "student", studentId, actorId);
