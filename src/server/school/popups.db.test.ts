// npm run test:db — the website pop-ups (T20.1): add (at most 10), change, switch off, order,
// remove — each in the audit log with readable values; another school's are never touched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import type { PopupInput } from "./popup-rules";
import { addPopup, listPopups, movePopup, removePopup, setPopupActive, updatePopup } from "./popups";

const run = Date.now().toString(36);
let S: number;
let O: number;
let actor: number;
const sdb = () => forSchool(S);
const input = (title: string, x: Partial<PopupInput> = {}): PopupInput => ({ title, body: null, linkLabel: null, linkUrl: null, startsAt: null, endsAt: null, autoCloseSec: 8, everyPage: false, isActive: true, ...x });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `pp-${run}`, nameBn: "পপআপ", nameEn: "Popup", levels: [] } })).id;
  O = (await db.school.create({ data: { code: `pp2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `pp-${run}@x.test` } })).id;
});

afterAll(async () => {
  await db.sitePopup.deleteMany({ where: { schoolId: { in: [S, O] } } });
  await db.auditLog.deleteMany({ where: { schoolId: S } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.deleteMany({ where: { id: { in: [S, O] } } });
});

describe("the website pop-ups (T20.1)", () => {
  it("added in order, at most 10; the audit log has the dates as typed (Dhaka)", async () => {
    const a = await addPopup(sdb(), S, input("ভর্তি চলছে", { startsAt: new Date("2026-12-10T03:00:00Z") }), actor);
    expect(a.ok).toBe(true);
    for (let n = 2; n <= 10; n++) expect((await addPopup(sdb(), S, input(`বার্তা ${n}`), actor)).ok).toBe(true);
    expect(await addPopup(sdb(), S, input("একাদশ"), actor)).toEqual({ ok: false, error: "tooMany" });
    const rows = await listPopups(sdb());
    expect(rows.map((r) => r.title).slice(0, 2)).toEqual(["ভর্তি চলছে", "বার্তা 2"]);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "SitePopup", action: "CREATE" }, orderBy: { id: "asc" } });
    expect((log.after as Record<string, unknown>).startsAt).toBe("2026-12-10T09:00");
  });

  it("change, switch off, move up, remove", async () => {
    const [first, second] = await listPopups(sdb());
    expect(await updatePopup(sdb(), S, first.id, input("ভর্তি চলছে ২০২৭", { linkLabel: "আবেদন", linkUrl: "/admission", autoCloseSec: 10 }), actor)).toBe(true);
    await setPopupActive(sdb(), S, second.id, false, actor);
    await movePopup(sdb(), S, second.id, -1, actor);
    const rows = await listPopups(sdb());
    expect(rows.slice(0, 2).map((r) => [r.title, r.isActive, r.autoCloseSec])).toEqual([["বার্তা 2", false, 8], ["ভর্তি চলছে ২০২৭", true, 10]]);
    await removePopup(sdb(), S, second.id, actor);
    expect(await sdb().sitePopup.count()).toBe(9);
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "SitePopup", action: "DELETE" } })).toBe(1);
  });

  it("another school's pop-up can't be changed or removed", async () => {
    const other = await db.sitePopup.create({ data: { schoolId: O, title: "অন্যের" } });
    expect(await updatePopup(sdb(), S, other.id, input("দখল"), actor)).toBe(false);
    await removePopup(sdb(), S, other.id, actor);
    expect((await db.sitePopup.findUniqueOrThrow({ where: { id: other.id } })).title).toBe("অন্যের");
  });
});
