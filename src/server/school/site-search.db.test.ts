// npm run test:db — the website's search: only what the site shows (website notices that are out,
// not drafts or inside-only ones), every word must match, Bangla and English digits alike, the
// site's pages by name, never another school's rows.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { siteSearch } from "./site-search";
import { searchTerms } from "./site-search-rules";

const run = Date.now().toString(36);
const now = new Date("2026-12-13T06:00:00Z");
let S: number;
let O: number;
const ids = (hits: { id: string }[]) => hits.map((h) => h.id);
const find = (school: number, q: string) => siteSearch(school, searchTerms(q)!, now);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `ss-${run}`, nameBn: "খোঁজ", nameEn: "Search", levels: [] } })).id;
  O = (await db.school.create({ data: { code: `so-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  const by = (schoolId: number) => db.user.create({ data: { schoolId, email: `ss-${schoolId}-${run}@x.test` } }).then((u) => u.id);
  const [a, b] = [await by(S), await by(O)];
  const day = new Date("2026-12-01T00:00:00Z");
  await db.notice.createMany({ data: [
    { schoolId: S, createdById: a, title: "বার্ষিক ক্রীড়া প্রতিযোগিতা ২০২৬", body: "মাঠে সকাল ৯টায়", onWebsite: true, publishedAt: day },
    { schoolId: S, createdById: a, title: "ক্রীড়া খসড়া", body: "draft", onWebsite: true, publishedAt: null },
    { schoolId: S, createdById: a, title: "শিক্ষকদের ক্রীড়া সভা", body: "ভেতরের", onWebsite: false, publishedAt: day },
    { schoolId: S, createdById: a, title: "ক্রীড়া আগামীতে", body: "later", onWebsite: true, publishedAt: new Date("2027-01-01T00:00:00Z") },
    { schoolId: O, createdById: b, title: "অন্য স্কুলের ক্রীড়া", body: "x", onWebsite: true, publishedAt: day },
  ] });
  await db.facility.create({ data: { schoolId: S, name: "Science Lab", description: "আধুনিক বিজ্ঞানাগার" } });
  await db.committeeMember.create({ data: { schoolId: S, name: "আব্দুল করিম", post: "সভাপতি", phone: "01700000000" } });
  await db.galleryPhoto.create({ data: { schoolId: S, imageUrl: "x.jpg", thumbUrl: "x-t.jpg", caption: "ক্রীড়া দিবস", album: "ক্রীড়া 2026", takenOn: day } });
});

afterAll(async () => {
  for (const schoolId of [S, O]) {
    const where = { schoolId };
    await db.notice.deleteMany({ where });
    await db.facility.deleteMany({ where });
    await db.committeeMember.deleteMany({ where });
    await db.galleryPhoto.deleteMany({ where });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
});

describe("the website's search", () => {
  it("finds only what the site shows, from this school", async () => {
    const hits = await find(S, "ক্রীড়া");
    expect(hits.filter((h) => h.kind === "notice").map((h) => h.title)).toEqual(["বার্ষিক ক্রীড়া প্রতিযোগিতা ২০২৬"]);
    expect(hits.some((h) => h.kind === "photo")).toBe(true);
    expect(hits.some((h) => h.title.includes("অন্য"))).toBe(false);
  });

  it("every word must match; Bangla and English digits are the same number", async () => {
    expect(ids(await find(S, "ক্রীড়া 2026")).filter((i) => i.startsWith("notice"))).toHaveLength(1);
    expect(ids(await find(S, "ক্রীড়া ২০২৬")).some((i) => i.startsWith("photo"))).toBe(true); // the album says "2026"
    expect(await find(S, "ক্রীড়া ফুটবল")).toEqual([]);
  });

  it("facilities (English case ignored), the committee by post — never by its phone — and the pages", async () => {
    expect((await find(S, "science lab"))[0]).toMatchObject({ kind: "facility", href: expect.stringMatching(/^\/facilities\?facility=\d+$/) });
    expect((await find(S, "সভাপতি")).find((h) => h.kind === "member")?.title).toBe("আব্দুল করিম");
    expect(await find(S, "01700000000")).toEqual([]);
    expect((await find(S, "যোগাযোগ"))[0]).toMatchObject({ kind: "page", pageKey: "contact" });
  });
});
