// Files from this server's disk to S3-compatible storage (T7.9). Reads the S3_* settings from
// .env (STORAGE_DRIVER itself doesn't matter here), so run it BEFORE switching to s3:
//   npm run storage:check              put, read back and delete one small test file
//   npm run storage:copy -- --dry-run  only list what would be copied
//   npm run storage:copy               copy every file under STORAGE_DIR (default ./storage)
// Files already in the bucket with the same size are skipped, so it can run again after a
// break. Nothing is deleted on either side: keep the local folder until the site works on s3.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { isSafeKey } from "../src/server/storage/keys";
import { s3Config, s3Store } from "../src/server/storage/s3";

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile()) yield full;
  }
}

async function check() {
  const cfg = s3Config();
  const store = s3Store(cfg);
  const key = `storage-check-${Date.now().toString(36)}.pdf`;
  const body = Buffer.from(`storage check ${new Date().toISOString()}`);
  console.log(`Bucket "${cfg.bucket}" at ${cfg.endpoint} (${cfg.pathStyle ? "path style" : "virtual host"}, region ${cfg.region})`);
  await store.put(key, body);
  console.log("  ✓ put");
  const back = await store.get(key);
  if (!back?.equals(body)) throw new Error("read back a different file");
  console.log("  ✓ get");
  await store.delete(key);
  if ((await store.head(key)) !== null) throw new Error("the test file is still there after delete");
  console.log("  ✓ delete\nS3 storage works. Set STORAGE_DRIVER=\"s3\" after `npm run storage:copy`.");
}

async function copy(dryRun: boolean) {
  const root = path.resolve(process.env.STORAGE_DIR ?? "storage");
  const store = s3Store(s3Config());
  let copied = 0, skipped = 0, failed = 0, odd = 0;
  for await (const file of walk(root)) {
    const key = path.relative(root, file).split(path.sep).join("/");
    if (!isSafeKey(key) || key.endsWith(".tmp")) {
      odd++;
      console.log(`  - not a stored file, left out: ${key}`);
      continue;
    }
    try {
      const body = await readFile(file);
      if ((await store.head(key)) === body.length) {
        skipped++;
        continue;
      }
      if (!dryRun) await store.put(key, body);
      copied++;
      console.log(`  ${dryRun ? "would copy" : "✓"} ${key}`);
    } catch (e) {
      failed++;
      console.log(`  ✗ ${key}: ${(e as Error).message}`);
    }
  }
  console.log(`${dryRun ? "Would copy" : "Copied"} ${copied}, already there ${skipped}, failed ${failed}, left out ${odd} (from ${root})`);
  if (failed) process.exitCode = 1;
}

const args = process.argv.slice(2);
(args.includes("check") ? check() : copy(args.includes("--dry-run"))).catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exitCode = 1;
});
