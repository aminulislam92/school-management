// npm run test:db — notices (T5.12): draft → publish → back, who reads which, the PDF, delete.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { deleteNotice, getNotice, listNotices, noticesFor, saveNotice, setAttachment, setPublished } from "./notices";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const pdf = Buffer.from("%PDF-1.4\n% test\n");

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `NT ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `nt-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`nt-${run}`);
  other = await make(`nt2-${run}`);
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.seven = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 10 } })).id;
  id.sixA = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  id.otherClass = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: other, order: 9 } })).id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    for (const n of await db.notice.findMany({ where, select: { attachmentUrl: true } })) if (n.attachmentUrl) await getFileStore().delete(n.attachmentUrl);
    await db.notice.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.user.deleteMany({ where });
    await db.academicSession.deleteMany({ where });
    await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
    await db.gradeScale.deleteMany({ where });
    await db.smsTemplate.deleteMany({ where });
    await db.leaveType.deleteMany({ where });
    await db.feeType.deleteMany({ where });
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

const input = (o: object) => ({ title: "নোটিশ", body: "বিস্তারিত", audience: "ALL" as const, classId: null, sectionId: null, onWebsite: false, ...o });

describe("notices", () => {
  it("drafts; another school's class is refused; edited and logged", async () => {
    expect(await saveNotice(sdb(), S, null, input({ audience: "CLASS", classId: id.otherClass }), actor)).toEqual({ ok: false, errors: { classId: "classId" } });
    const a = await saveNotice(sdb(), S, null, input({ title: "শীতকালীন ছুটি" }), actor);
    const b = await saveNotice(sdb(), S, null, input({ title: "স্টাফ সভা", audience: "STAFF" }), actor);
    const c = await saveNotice(sdb(), S, null, input({ title: "ষষ্ঠ শ্রেণির অভিভাবক সভা", audience: "CLASS", classId: id.six }), actor);
    const d = await saveNotice(sdb(), S, null, input({ title: "সপ্তম শ্রেণি", audience: "CLASS", classId: id.seven }), actor);
    const e = await saveNotice(sdb(), S, null, input({ title: "ষষ্ঠ-A", audience: "SECTION", sectionId: id.sixA }), actor);
    if (!a.ok || !b.ok || !c.ok || !d.ok || !e.ok) throw new Error("save");
    Object.assign(id, { a: a.id, b: b.id, c: c.id, d: d.id, e: e.id });
    expect(await saveNotice(sdb(), S, id.a, input({ title: "শীতকালীন ছুটি ২০২৬" }), actor)).toEqual({ ok: true, id: id.a });
    expect((await getNotice(sdb(), id.a))?.title).toBe("শীতকালীন ছুটি ২০২৬");
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "Notice", entityId: String(id.a) } })).toBe(2);
    expect(await getNotice(forSchool(other), id.a)).toBeNull();
  });

  it("nobody reads a draft; published: each reader sees theirs", async () => {
    expect(await noticesFor(sdb(), { kind: "staff" })).toEqual([]);
    for (const k of ["a", "b", "c", "d", "e"]) await setPublished(sdb(), S, id[k], true, actor);
    const titles = async (v: Parameters<typeof noticesFor>[1]) => (await noticesFor(sdb(), v, 10)).map((n) => n.id).sort();
    expect(await titles({ kind: "staff" })).toEqual([id.a, id.b].sort());
    expect(await titles({ kind: "family", classIds: [id.six], sectionIds: [id.sixA] })).toEqual([id.a, id.c, id.e].sort());
    expect(await titles({ kind: "family", classIds: [id.seven], sectionIds: [] })).toEqual([id.a, id.d].sort());
    expect(await noticesFor(forSchool(other), { kind: "staff" })).toEqual([]);
    expect((await listNotices(sdb(), "draft", 1)).total).toBe(0);
    await setPublished(sdb(), S, id.d, false, actor);
    expect(await titles({ kind: "family", classIds: [id.seven], sectionIds: [] })).toEqual([id.a]);
  });

  it("the PDF: only a PDF; replaced; private key in this school's folder", async () => {
    expect(await setAttachment(sdb(), S, id.a, Buffer.from("<html>"), actor)).toEqual({ ok: false, error: "notPdf" });
    const r1 = await setAttachment(sdb(), S, id.a, pdf, actor);
    if (!r1.ok) throw new Error("pdf");
    expect(r1.key).toMatch(new RegExp(`^schools/${S}/notices/${id.a}-[a-f0-9]{12}\\.pdf$`));
    const r2 = await setAttachment(sdb(), S, id.a, pdf, actor);
    expect(r2.ok && (await getFileStore().get(r1.key))).toBeNull(); // the old file is gone
    expect(await setAttachment(forSchool(other), other, id.a, pdf, actor)).toEqual({ ok: false, error: "notFound" });
  });

  it("delete: not while published; a draft goes with its PDF", async () => {
    expect(await deleteNotice(sdb(), S, id.a, actor)).toEqual({ ok: false, error: "published" });
    await setPublished(sdb(), S, id.a, false, actor);
    const key = (await getNotice(sdb(), id.a))!.attachmentUrl!;
    expect(await deleteNotice(sdb(), S, id.a, actor)).toEqual({ ok: true });
    expect(await getNotice(sdb(), id.a)).toBeNull();
    expect(await getFileStore().get(key)).toBeNull();
  });
});
