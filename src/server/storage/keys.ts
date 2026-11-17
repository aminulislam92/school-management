// File keys and their content types: plain rules, no storage and no `server-only`, so the
// drivers (./index local, ./s3) and the copy script (scripts/storage-copy.ts) share them.

/** Keys look like "schools/12/logo-k3j9x2.png": lowercase, no "..", no leading "/". */
const SAFE_KEY = /^(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9_.-]*$/;

export function isSafeKey(key: string): boolean {
  return key.length <= 200 && SAFE_KEY.test(key) && !key.split("/").some((part) => part === ".." || part.startsWith("."));
}

/** Content type from the file name (we only store a few kinds). */
export function contentTypeFor(key: string): string {
  const ext = key.slice(key.lastIndexOf(".") + 1);
  return { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", pdf: "application/pdf" }[ext] ?? "application/octet-stream";
}
