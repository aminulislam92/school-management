// Filling the file register with what was stored before it existed (T18.1) — npm run files:register.
// Every key a school's rows point at gets a row (its size read from the storage; a missing file is
// counted); with the local storage also every file in the school's folder no row points at (an
// unused leftover, for the file manager to show). S3 can't be listed here: only the used ones.
// Safe to run again. A system job: plain `db` for the schools, `sdb` for each school's rows.
import "server-only";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { isSafeKey } from "@/server/storage/keys";
import { noteStored } from "./register";
import { keysInUse } from "./usage";

export type BackfillReport = { schools: number; added: number; missing: number; leftovers: number; listed: boolean };

async function localKeys(schoolId: number): Promise<string[]> {
  const root = path.resolve(process.env.STORAGE_DIR ?? "storage");
  const base = path.join(root, "schools", String(schoolId));
  const out: string[] = [];
  const walk = async (dir: string) => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (!e.name.endsWith(".tmp")) {
        const key = path.relative(root, full).split(path.sep).join("/");
        if (isSafeKey(key)) out.push(key);
      }
    }
  };
  await walk(base);
  return out;
}

export async function backfillRegister(opts: { schoolId?: number } = {}): Promise<BackfillReport> {
  const listed = (process.env.STORAGE_DRIVER ?? "local") === "local";
  const schools = await db.school.findMany({ where: opts.schoolId ? { id: opts.schoolId } : {}, select: { id: true } });
  const store = getFileStore();
  const r: BackfillReport = { schools: schools.length, added: 0, missing: 0, leftovers: 0, listed };
  for (const s of schools) {
    const sdb = forSchool(s.id);
    const known = new Set((await sdb.storedFile.findMany({ select: { key: true } })).map((f) => f.key));
    const used = await keysInUse(sdb);
    for (const key of used) {
      if (known.has(key) || !key.startsWith(`schools/${s.id}/`)) continue;
      const body = await store.get(key);
      if (!body) {
        r.missing++;
        continue;
      }
      await noteStored(key, body.length);
      known.add(key);
      r.added++;
    }
    if (!listed) continue;
    for (const key of await localKeys(s.id)) {
      if (known.has(key)) continue;
      const body = await store.get(key);
      if (!body) continue;
      await noteStored(key, body.length);
      known.add(key);
      r.leftovers++;
    }
  }
  return r;
}
