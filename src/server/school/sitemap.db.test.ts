// npm run test:db — a school's sitemap (T19.2): home and notices always; a page only when it has
// something (teachers, gallery, committee, facilities); every public notice, never a draft or one
// not on the website; on the school's address; a closed school has none.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { schoolSitemap } from "./sitemap";

const run = Date.now().toString(36);
const NOW = new Date("2026-12-08T06:00:00Z");
let S: number;
const id: Record<string, number> = {};

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `sm-${run}`, nameBn: "সাইটম্যাপ", nameEn: "Sitemap", levels: [] } })).id;
  const user = (await db.user.create({ data: { schoolId: S, email: `sm-${run}@x.test` } })).id;
  const notice = (title: string, x: object) => db.notice.create({ data: { schoolId: S, title, body: "x", createdById: user, ...x } });
  id.pub = (await notice("প্রকাশিত", { onWebsite: true, publishedAt: new Date("2026-12-01T00:00:00Z") })).id;
  id.draft = (await notice("খসড়া", { onWebsite: true, publishedAt: null })).id;
  id.inside = (await notice("ভেতরের", { onWebsite: false, publishedAt: new Date("2026-12-01T00:00:00Z") })).id;
  id.later = (await notice("পরে", { onWebsite: true, publishedAt: new Date("2026-12-20T00:00:00Z") })).id;
  await db.facility.create({ data: { schoolId: S, name: "লাইব্রেরি" } });
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.facility.deleteMany({ where });
  await db.notice.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("schoolSitemap (T19.2)", () => {
  it("the pages that have something, the public notices, on the school's address", async () => {
    const urls = (await schoolSitemap({ id: S, status: "ACTIVE" }, "https://sm.example.com", NOW)).map((e) => e.url);
    expect(urls).toEqual(["https://sm.example.com/", "https://sm.example.com/notices", "https://sm.example.com/facilities", `https://sm.example.com/notices/${id.pub}`]);
  });
  it("a closed school: nothing", async () => {
    expect(await schoolSitemap({ id: S, status: "SUSPENDED" }, "https://sm.example.com", NOW)).toEqual([]);
  });
});
