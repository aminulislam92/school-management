"use server";
// T2.23: /admin/students/session-fix — move the ticked students to the right session.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { moveToSession } from "./session-correction";

export type SessionFixState = { error?: string; at?: number };

/** Bound to the page's choice: moveToSessionAction.bind(null, fromId, classId, toId). */
export async function moveToSessionAction(fromId: number, classId: number, toId: number, _prev: SessionFixState, formData: FormData): Promise<SessionFixState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const enrollmentIds = formData.getAll("e").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  const r = await moveToSession(sdb, school.id, { fromId, classId, toId, enrollmentIds }, user.id, toDhakaYmd(new Date()));
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/students");
  redirect(`/admin/students/session-fix?from=${fromId}&class=${classId}&to=${toId}&done=${r.moved}-${r.billsMade}-${r.oneTimeRemoved}`);
}
