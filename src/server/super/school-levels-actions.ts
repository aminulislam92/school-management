"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/server/auth/dal";
import { setSchoolLevels } from "./school-levels";

export type LevelsState = { error?: string; level?: string; students?: number; saved?: boolean; at?: number };

export async function setSchoolLevelsAction(schoolId: number, _prev: LevelsState, formData: FormData): Promise<LevelsState> {
  const user = await assertPermission("super.manage");
  const r = await setSchoolLevels(schoolId, formData.getAll("levels").map(String), user.id);
  const at = Date.now();
  if (!r.ok) return r.error === "hasStudents" ? { error: r.error, level: r.level, students: r.students, at } : { error: r.error, at };
  revalidatePath(`/super/schools/${schoolId}`);
  revalidatePath("/super/schools");
  return { saved: true, at };
}
