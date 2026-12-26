"use server";
// The file manager's "shrink" and "clear out unused files" (T18.9, T18.10). Each needs file.manage
// and the files' own kinds (file-access.ts); a view-only school saves nothing (assertPermission).
// shrinkPreviewAction only measures (nothing saved); the others come back to the page with a note.
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { schoolFeatures } from "@/server/school/plan-access";
import { popupTag } from "@/server/school/site-popup";
import { FILES_PAGE_SIZE, visibleKinds } from "./file-access";
import { SHRINK_LEVELS, shrinkPlan, type ShrinkLevel, type ShrinkPlan } from "./image-rules";
import { shrinkFiles, shrinkPreview, trashUnused } from "./rework";

/** The person, the school and the asked files they may touch (each kind checked; at most a page). */
async function allowedKeys(formData: FormData) {
  const user = await assertPermission("file.manage");
  const { school, sdb } = await getSchoolDb();
  const visible = visibleKinds(user.roles, await schoolFeatures(school.id));
  const asked = [...new Set(formData.getAll("key").map(String).filter(Boolean))].slice(0, FILES_PAGE_SIZE);
  const files = asked.length ? await sdb.storedFile.findMany({ where: { key: { in: asked }, deletedAt: null, kind: { in: visible } }, select: { key: true } }) : [];
  return { user, school, sdb, visible, keys: files.map((f) => f.key) };
}

/** The level and, for "your own", the side (px) and size (KB) from the form; null = not a sensible choice. */
function planOf(formData: FormData): ShrinkPlan | null {
  const level = String(formData.get("level") ?? "");
  if (!(SHRINK_LEVELS as readonly string[]).includes(level)) return null;
  const num = (k: string) => {
    const v = String(formData.get(k) ?? "").trim();
    return v ? Number(v) : null;
  };
  return shrinkPlan(level as ShrinkLevel, { maxSide: num("maxSide"), maxKb: num("maxKb") });
}

export type ShrinkPreviewState = {
  at?: number;
  error?: "plan" | "nothing";
  files?: number; // how many measured
  before?: number;
  after?: number;
  worth?: number; // how many would get at least 5% smaller
  picture?: string | null; // one file: the result, to look at
};

/** Measures what shrinking the ticked files would give; nothing is saved. */
export async function shrinkPreviewAction(_prev: ShrinkPreviewState, formData: FormData): Promise<ShrinkPreviewState> {
  const { sdb, keys } = await allowedKeys(formData);
  const plan = planOf(formData);
  if (!plan) return { error: "plan", at: Date.now() };
  let before = 0;
  let after = 0;
  let worth = 0;
  let files = 0;
  let picture: string | null = null;
  for (const key of keys) {
    const p = await shrinkPreview(sdb, key, plan, keys.length === 1);
    if (!p.ok) continue;
    files++;
    before += p.before;
    after += p.worth ? p.after : p.before;
    if (p.worth) worth++;
    picture = p.picture;
  }
  if (!files) return { error: "nothing", at: Date.now() };
  return { files, before, after, worth, picture, at: Date.now() };
}

/** Back to the file manager (only its own addresses), with a note. */
function back(formData: FormData, done: string, counts: Record<string, number>): never {
  const raw = String(formData.get("back") ?? "");
  const url = new URL(/^\/admin\/files(\?[\w%=&.+-]*)?$/.test(raw) ? raw : "/admin/files", "http://x");
  for (const k of ["done", "n", "u", "s"]) url.searchParams.delete(k);
  url.searchParams.set("done", done);
  for (const [k, v] of Object.entries(counts)) url.searchParams.set(k, String(v));
  revalidatePath("/", "layout"); // every page that showed a changed picture (the website too)
  redirect(`${url.pathname}${url.search}`);
}

/** Shrinks the ticked files (each kept only when 5% smaller); the old ones go to the trash. */
export async function shrinkFilesAction(formData: FormData) {
  const { user, school, sdb, keys } = await allowedKeys(formData);
  const plan = planOf(formData);
  const r = plan ? await shrinkFiles(sdb, school.id, keys, plan, user.id) : { done: 0, skipped: keys.length, saved: 0 };
  updateTag(popupTag(school.id)); // a pop-up's picture may have changed (T20)
  back(formData, "shrunk", { n: r.done, u: r.skipped, s: Math.round(r.saved / 1024) });
}

/** Every unused file the person may see (or only those older than 30 days) to the trash. */
export async function trashUnusedAction(formData: FormData) {
  const user = await assertPermission("file.manage");
  const { school, sdb } = await getSchoolDb();
  const visible = visibleKinds(user.roles, await schoolFeatures(school.id));
  const days = formData.get("old") === "1" ? 30 : null;
  const r = await trashUnused(sdb, school.id, visible, days, user.id);
  updateTag(popupTag(school.id));
  back(formData, "trashedUnused", { n: r.n, s: Math.round(r.bytes / 1024) });
}
