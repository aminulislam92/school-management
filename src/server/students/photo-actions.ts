"use server";

// Uploading goes through POST /api/files/upload (a file is a big body, not a form field);
// removing is a small action.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { removeStudentPhoto } from "./photo";

export async function removeStudentPhotoAction(studentId: number): Promise<{ ok: boolean }> {
  const user = await assertPermission("student.write");
  if (!Number.isInteger(studentId) || studentId <= 0) return { ok: false };
  const { school, sdb } = await getSchoolDb();
  const ok = await removeStudentPhoto(sdb, school.id, studentId, user.id);
  revalidatePath("/admin/students");
  return { ok };
}
