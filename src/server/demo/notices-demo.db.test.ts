// npm run test:db — the notices demo: published over the last two weeks (none in the future), on
// the website only those for everyone, one for a class, one draft; the bell told; again adds nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { closePdfBrowser } from "@/server/pdf/engine";
import { fillNoticesDemo } from "./notices-demo";

const run = Date.now().toString(36);
const NOW = new Date("2026-12-13T12:00:00+06:00");
let S: number;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `nd-${run}`, nameBn: "নোটিশ স্কুল", nameEn: "Notice School", levels: [] } })).id;
  await db.user.create({ data: { schoolId: S, email: `nd-${run}@x.test`, roles: { create: { role: "ADMIN" } } } });
  await db.user.create({ data: { schoolId: S, email: `nd-t-${run}@x.test`, roles: { create: { role: "TEACHER" } } } });
  const cls = await db.schoolClass.create({ data: { schoolId: S, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } });
  await db.section.create({ data: { schoolId: S, classId: cls.id, name: "A" } });
}, 60_000);

afterAll(async () => {
  await closePdfBrowser().catch(() => {}); // the exam notice's PDF may have started one
  const where = { schoolId: S };
  for (const m of ["notification", "auditLog", "notice", "section", "schoolClass"] as const) await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("notices demo", () => {
  it("published over two weeks, website only for everyone, a class notice, a draft; the bell; again nothing", async () => {
    const r = await fillNoticesDemo(S, NOW);
    expect([r.notices, r.published, r.onWebsite]).toEqual([8, 7, 4]);
    expect(r.withPdf).toBeLessThanOrEqual(1); // where this machine can make PDFs
    const rows = await db.notice.findMany({ where: { schoolId: S }, select: { title: true, audience: true, onWebsite: true, publishedAt: true, classId: true } });
    expect(rows.filter((n) => n.publishedAt && n.publishedAt > NOW)).toHaveLength(0);
    expect(rows.filter((n) => n.onWebsite).every((n) => n.audience === "ALL")).toBe(true);
    expect(rows.find((n) => n.audience === "CLASS")?.classId).not.toBeNull();
    expect(rows.filter((n) => !n.publishedAt).map((n) => n.title)).toEqual(["বার্ষিক ক্রীড়া প্রতিযোগিতা"]);
    expect(await db.notification.count({ where: { schoolId: S, kind: "notice.published" } })).toBeGreaterThan(0);
    const again = await fillNoticesDemo(S, NOW);
    expect([again.notices, again.skipped]).toEqual([0, 8]);
  }, 60_000);
});
