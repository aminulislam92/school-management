// The storage limit (T18.2), no database: the plan's MB, a school's bytes, where it stands. The
// dashboard card, the upload check, the bell and the tests share it.
export const MB = 1024 * 1024;
/** From this share of the limit the card turns amber and the admins hear once. */
export const WARN_SHARE = 0.8;
/** Starting limits for plans named so (the migration sets them; the super admin may change them). */
export const SUGGESTED_STORAGE_MB = { basic: 500, standard: 2048, premium: 10240 } as const;

export type StorageLevel = "none" | "ok" | "warn" | "full";

/** Where a school stands: no limit, fine, from 80%, or full (nothing new may be uploaded). */
export function storageState(usedBytes: number, limitMb: number | null): { level: StorageLevel; share: number; limitBytes: number | null } {
  if (limitMb === null) return { level: "none", share: 0, limitBytes: null };
  const limitBytes = limitMb * MB;
  const share = limitBytes > 0 ? usedBytes / limitBytes : 1;
  return { level: share >= 1 ? "full" : share >= WARN_SHARE ? "warn" : "ok", share, limitBytes };
}

/** The bell's step for this share (80, 100), or null below 80%. */
export const alertStep = (share: number): 80 | 100 | null => (share >= 1 ? 100 : share >= WARN_SHARE ? 80 : null);

/** A size for people: MB below 1 GB, otherwise GB (the number is formatted by the page). */
export function sizeParts(bytes: number): { n: number; unit: "MB" | "GB" } {
  const mb = bytes / MB;
  return mb >= 1024 ? { n: Math.round((mb / 1024) * 10) / 10, unit: "GB" } : { n: Math.round(mb * 10) / 10, unit: "MB" };
}
