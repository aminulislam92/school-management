// Sends one backup archive to S3-compatible storage off this server (T7.11), called by
// scripts/backup.sh inside the `migrate` image. Its own settings, so the backups can go to a
// different bucket (and account) than the site's files:
//   BACKUP_S3_ENDPOINT, BACKUP_S3_REGION, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID,
//   BACKUP_S3_SECRET_ACCESS_KEY, BACKUP_S3_FORCE_PATH_STYLE
// Saved as backups/<file name>. Old copies there: a lifecycle rule on the bucket deletes them.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { s3Config, s3Store } from "../src/server/storage/s3";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: backup-upload.ts <file>");
  const env = Object.fromEntries(
    ["ENDPOINT", "REGION", "BUCKET", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY", "FORCE_PATH_STYLE"].map((k) => [`S3_${k}`, process.env[`BACKUP_S3_${k}`]]),
  );
  const cfg = s3Config(env);
  const store = s3Store(cfg);
  const key = `backups/${path.basename(file)}`;
  const body = await readFile(file);
  await store.put(key, body);
  // read the size back: a copy we can't see isn't a copy
  const size = await store.head(key);
  if (size !== body.length) throw new Error(`the bucket has ${size ?? "nothing"} bytes, we sent ${body.length}`);
  console.log(`  ✓ copied to ${cfg.bucket}/${key} (${(body.length / 1048576).toFixed(1)} MB)`);
}

main().catch((e) => {
  console.error(`  ✗ off-server copy failed: ${(e as Error).message.replace(/BACKUP_S3_|S3_/g, "BACKUP_S3_")}`);
  process.exitCode = 1;
});
