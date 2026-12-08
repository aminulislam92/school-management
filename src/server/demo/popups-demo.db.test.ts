// npm run test:db — the pop-ups demo (T20.3) through the real rules: three pop-ups (one with a
// WebP picture), the first one is what the home page shows, the health warning on other pages,
// the sports day not yet; once only.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { activePopup, popupState } from "@/server/school/popup-rules";
import { listPopups } from "@/server/school/popups";
import { fillPopupsDemo } from "./popups-demo";

const run = Date.now().toString(36);
const NOW = new Date("2026-12-08T06:00:00Z");
let S: number;
let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "popups-demo-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `pd-${run}`, nameBn: "পপআপ ডেমো", nameEn: "Popup Demo", levels: [] } })).id;
  await db.user.create({ data: { schoolId: S, email: `pd-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.sitePopup.deleteMany({ where });
  await db.storedFile.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("the pop-ups demo (T20.3)", () => {
  it("three pop-ups, one picture; home: admission, other pages: the warning; the sports day not yet; again adds nothing", async () => {
    expect(await fillPopupsDemo(S, NOW)).toEqual({ popups: 3, pictures: 1 });
    const rows = await listPopups(forSchool(S));
    expect(rows.map((r) => popupState(r, NOW))).toEqual(["on", "on", "scheduled"]);
    expect(rows[0].imageUrl).toMatch(/^schools\/\d+\/site-popup-[a-f0-9]+\.webp$/);
    expect(activePopup(rows, NOW, true)?.title).toBe("২০২৭ শিক্ষাবর্ষে ভর্তি চলছে");
    expect(activePopup(rows, NOW, false)?.title).toBe("ডেঙ্গু থেকে সাবধান");
    expect(await db.storedFile.count({ where: { schoolId: S, kind: "sitePopup" } })).toBe(1);
    expect(await fillPopupsDemo(S, NOW)).toEqual({ popups: 0, pictures: 0 });
  }, 60_000);
});
