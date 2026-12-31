// npm run test:db — IndexNow (T19.8): one key per school, kept; the key file answers only that
// key; a ping lists the school's own addresses; closed, demo and localhost sites are never pinged.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { indexNowKey, isSchoolKey, pingIndexNow, pingNotice } from "./indexnow";

const run = Date.now().toString(36);
let U: number;
let S: number, L: number, X: number; // own domain, subdomain on localhost, closed
const ok = () => vi.fn(async () => new Response(null, { status: 202 }));

beforeAll(async () => {
  const mk = (code: string, extra: object = {}) => db.school.create({ data: { code, nameBn: code, nameEn: code, levels: [], ...extra } }).then((s) => s.id);
  S = await mk(`inx-s-${run}`, { customDomain: `inx-${run}.edu.bd` });
  L = await mk(`inx-l-${run}`);
  U = (await db.user.create({ data: { email: `inx-${run}@x.test` } })).id;
  X = await mk(`inx-x-${run}`, { customDomain: `inx-x-${run}.edu.bd`, status: "SUSPENDED" });
});
afterAll(async () => {
  await db.notice.deleteMany({ where: { schoolId: S } });
  await db.schoolWebsite.deleteMany({ where: { schoolId: { in: [S, L, X] } } });
  await db.school.deleteMany({ where: { id: { in: [S, L, X] } } });
  await db.user.delete({ where: { id: U } });
  await db.$disconnect();
});

describe("IndexNow", () => {
  it("makes one key per school and keeps it", async () => {
    const k = await indexNowKey(S);
    expect(k).toMatch(/^[0-9a-f]{32}$/);
    expect(await indexNowKey(S)).toBe(k);
    expect(await isSchoolKey(S, k)).toBe(true);
    expect(await isSchoolKey(L, k)).toBe(false);
    expect(await isSchoolKey(S, "nope")).toBe(false);
  });

  it("sends the school's own addresses with its key file", async () => {
    const f = ok();
    expect(await pingIndexNow(S, ["/notices/5", "/", "/"], f as never)).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.indexnow.org/indexnow");
    const key = await indexNowKey(S);
    expect(JSON.parse(String(init.body))).toEqual({ host: `inx-${run}.edu.bd`, key, keyLocation: `https://inx-${run}.edu.bd/${key}.txt`, urlList: [`https://inx-${run}.edu.bd/notices/5`, `https://inx-${run}.edu.bd/`] });
  });

  it("never pings a closed school or a site on localhost, and never throws", async () => {
    const f = ok();
    expect(await pingIndexNow(X, ["/"], f as never)).toBe(false);
    if (!(process.env.ROOT_DOMAIN ?? "localhost").includes(".")) expect(await pingIndexNow(L, ["/"], f as never)).toBe(false);
    expect(f).not.toHaveBeenCalled();
    expect(await pingIndexNow(S, ["/"], (async () => { throw new Error("offline"); }) as never)).toBe(false);
  });

  it("a notice only when it is on the website and published", async () => {
    const sdb = forSchool(S);
    const inside = await sdb.notice.create({ data: { schoolId: S, title: "ভিতরের", body: "x", audience: "STAFF", onWebsite: false, publishedAt: new Date(), createdById: U } });
    const site = await sdb.notice.create({ data: { schoolId: S, title: "সবার", body: "x", audience: "ALL", onWebsite: true, publishedAt: new Date(), createdById: U } });
    const f = ok();
    expect(await pingNotice(S, inside.id, f as never)).toBe(false);
    expect(await pingNotice(S, site.id, f as never)).toBe(true);
    expect(JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body)).urlList[0]).toBe(`https://inx-${run}.edu.bd/notices/${site.id}`);
  });
});
