"use server";

// Fixing a section's subjects from its list (/admin/students/subjects?…&edit=1): several
// students' group, electives and 4th in one save. Same rules as the student form (the service
// checks each one); the ones that don't pass come back with their reason.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { listSessions } from "./list";
import { saveSubjects } from "./subject-list";

export type SubjectEditState = { saved?: number; errors?: Record<number, string>; error?: string; at?: number };

const Changes = z
  .array(
    z.object({
      enrollmentId: z.number().int().positive(),
      groupId: z.number().int().positive().nullable(),
      electives: z.array(z.number().int().positive()).max(5),
      fourth: z.number().int().positive().nullable(),
    }),
  )
  .min(1)
  .max(300);

/** `where`: the students the list showed — a section, or the whole class. */
export async function saveSubjectsAction(where: { classId: number } | { sectionId: number }, _prev: SubjectEditState, formData: FormData): Promise<SubjectEditState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("changes") ?? ""));
  } catch {
    raw = null;
  }
  const parsed = Changes.safeParse(raw);
  if (!parsed.success) return { error: "nothing", at: Date.now() };
  const { viewingIds } = await listSessions(sdb);
  const r = await saveSubjects(sdb, school.id, where, viewingIds, parsed.data, user.id);
  revalidatePath("/admin/students/subjects");
  return { saved: r.saved, errors: r.errors, at: Date.now() };
}
