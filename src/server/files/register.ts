// The file register (T18.1), written by the storage itself on every put and delete
// (src/server/storage/index.ts), so no uploader can forget it. A system table: plain `db`. A failure
// here never fails the upload or the removal (the register can be rebuilt: npm run files:register).
import "server-only";
import { db } from "@/lib/db";
import { contentTypeFor } from "@/server/storage/keys";
import { fileOf } from "./file-kinds";

/** A file was stored (new or replaced under the same key). */
export async function noteStored(key: string, bytes: number) {
  const f = fileOf(key);
  if (!f) return;
  try {
    const data = { schoolId: f.schoolId, kind: f.kind, bytes, contentType: contentTypeFor(key) };
    await db.storedFile.upsert({ where: { key }, create: { key, ...data }, update: { ...data, deletedAt: null } });
  } catch (e) {
    console.warn(`[files] couldn't register ${key}: ${e instanceof Error ? e.message : e}`);
  }
}

/** A file was removed from the storage. */
export async function noteRemoved(key: string) {
  if (!fileOf(key)) return;
  try {
    await db.storedFile.deleteMany({ where: { key } });
  } catch (e) {
    console.warn(`[files] couldn't unregister ${key}: ${e instanceof Error ? e.message : e}`);
  }
}

/** Who uploaded it (the upload route, after the upload went through). */
export async function noteUploader(keys: readonly string[], userId: number) {
  if (!keys.length) return;
  await db.storedFile.updateMany({ where: { key: { in: [...keys] }, uploadedById: null }, data: { uploadedById: userId } }).catch(() => {});
}
