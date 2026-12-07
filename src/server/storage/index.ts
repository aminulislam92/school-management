// File storage (logos, signatures, student photos, attachments).
// The app only talks to `FileStore`; which driver is behind it is decided by `.env`:
//   STORAGE_DRIVER=local   STORAGE_DIR=./storage   (default; files on this server's disk)
//   STORAGE_DRIVER=s3      S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, ... (T7.9, see ./s3.ts)
// Moving the files from one to the other: `npm run storage:copy` (scripts/storage-copy.ts).
import "server-only";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { noteRemoved, noteStored } from "@/server/files/register";
import { isSafeKey } from "./keys";
import { s3Config, s3Store } from "./s3";

export { contentTypeFor, isSafeKey } from "./keys";

export interface FileStore {
  put(key: string, body: Buffer): Promise<void>;
  /** null when the file does not exist. */
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

function localStore(dir: string): FileStore {
  const root = path.resolve(dir);
  const fileFor = (key: string) => {
    if (!isSafeKey(key)) throw new Error(`Unsafe file key: ${key}`);
    const file = path.resolve(root, key);
    if (!file.startsWith(root + path.sep)) throw new Error(`Unsafe file key: ${key}`);
    return file;
  };
  return {
    async put(key, body) {
      const file = fileFor(key);
      await mkdir(path.dirname(file), { recursive: true });
      // Write to a temp file first, so a reader never sees half a file.
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, body);
      await rename(tmp, file);
    },
    async get(key) {
      try {
        return await readFile(fileFor(key));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw e;
      }
    },
    async delete(key) {
      await rm(fileFor(key), { force: true });
    },
  };
}

/** T18.1: every put and delete also writes the file register (src/server/files/register.ts), whoever stores. */
function registered(inner: FileStore): FileStore {
  return {
    async put(key, body) {
      await inner.put(key, body);
      await noteStored(key, body.length);
    },
    get: (key) => inner.get(key),
    async delete(key) {
      await inner.delete(key);
      await noteRemoved(key);
    },
  };
}

let store: FileStore | undefined;

export function getFileStore(): FileStore {
  if (store) return store;
  const driver = process.env.STORAGE_DRIVER ?? "local";
  if (driver === "local") return (store = registered(localStore(process.env.STORAGE_DIR ?? "storage")));
  if (driver === "s3") return (store = registered(s3Store(s3Config())));
  throw new Error(`STORAGE_DRIVER must be "local" or "s3" (got "${driver}")`);
}

/** The address of a PUBLIC file (the school logo). Private files: signedFileUrl() in ./signed-url. */
export const fileUrl = (key: string | null | undefined) => (key ? `/api/files/${key}` : null);
