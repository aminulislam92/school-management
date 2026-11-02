"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { createSectionLogins, createStudentLogin, type LoginSlip } from "./login";

export type StudentLoginState = { error?: string; slips?: LoginSlip[]; failed?: number; at?: number };

/** One student, from their profile. Bound with the student id on the page (the previous state is not needed). */
export async function createStudentLoginAction(studentId: number): Promise<StudentLoginState> {
  const user = await assertPermission("user.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await createStudentLogin(sdb, school.id, studentId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  const s = await sdb.student.findUniqueOrThrow({ where: { id: studentId }, select: { nameBn: true, nameEn: true, enrollments: { where: { status: "ACTIVE", session: { isCurrent: true } }, take: 1, select: { roll: true } } } });
  revalidatePath(`/admin/students/${studentId}`);
  revalidatePath("/admin/users");
  return { slips: [{ studentId, nameBn: s.nameBn, nameEn: s.nameEn, roll: s.enrollments[0]?.roll ?? 0, username: r.username, tempPassword: r.tempPassword }], at: Date.now() };
}

/** Everyone in a section without a login. Bound with the section id on the page. */
export async function createSectionLoginsAction(sectionId: number): Promise<StudentLoginState> {
  const user = await assertPermission("user.manage");
  const { school, sdb } = await getSchoolDb();
  const r = await createSectionLogins(sdb, school.id, sectionId, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/students/logins");
  revalidatePath("/admin/users");
  return { slips: r.slips, failed: r.failed, at: Date.now() };
}
