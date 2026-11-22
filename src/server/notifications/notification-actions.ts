"use server";

// Marking one's own notifications read (T14.2). Open in view-only mode like one's own password
// or the language (listed in write-guard.test.ts): it only touches the person's own rows.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { requireUser } from "@/server/auth/dal";
import { markRead } from "./notify";

/** One (on click), or all. */
export async function markNotificationsReadAction(ids: number[] | "all"): Promise<{ ok: true; changed: number }> {
  const user = await requireUser();
  const { sdb } = await getSchoolDb();
  const clean = ids === "all" ? "all" : ids.filter((id) => Number.isInteger(id) && id > 0).slice(0, 100);
  const changed = await markRead(sdb, user.id, clean);
  if (changed) {
    revalidatePath("/admin/notifications");
    revalidatePath("/portal/notifications");
  }
  return { ok: true, changed };
}
