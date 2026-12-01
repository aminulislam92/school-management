"use server";

// The library's rules (T16.2): the admin's (library.settings) — fees and fines are money. Logged.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseLibrarySettings } from "@/server/services/library";
import { saveLibrarySettings } from "./settings";

export type LibrarySettingsState = { error?: string; values?: Record<string, string>; done?: boolean; at?: number };

export async function saveLibrarySettingsAction(_prev: LibrarySettingsState, formData: FormData): Promise<LibrarySettingsState> {
  const user = await assertPermission("library.settings");
  const values = Object.fromEntries([...formData.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));
  const { school, sdb } = await getSchoolDb();
  const classIds = (await sdb.schoolClass.findMany({ select: { id: true } })).map((c) => c.id);
  const r = parseLibrarySettings((k) => values[k] ?? null, classIds);
  if (!r.ok) return { error: r.error.startsWith("class:") ? "classLimit" : r.error, values, at: Date.now() };
  await saveLibrarySettings(sdb, school.id, user.id, r.value);
  revalidatePath("/admin/library", "layout");
  return { done: true, values, at: Date.now() };
}
