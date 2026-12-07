// npm run test:db — the file manager's list (T18.3): only the kinds asked for, used / unused,
// the search by owner (a student's name or code), by file name and by uploader; where each file
// is used with its link; the trash and other schools never shown.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { parseFileQuery } from "./file-access";
import { listFiles } from "./manager";

const run = Date.now().toString(36);
let S: number;
let O: number;
const id: Record<string, number> = {};
const key = (n: string, school = S) => `schools/${school}/${n}`;
const reg = (k: string, kind: string, bytes: number, extra: object = {}) =>
  db.storedFile.create({ data: { schoolId: Number(k.split("/")[1]), key: k, kind, bytes, contentType: k.endsWith(".pdf") ? "application/pdf" : "image/webp", ...extra } });
const list = (sp: Record<string, string>, kinds = ["studentPhoto", "staffPhoto", "noticePdf", "logo"] as const) => listFiles(forSchool(S), S, kinds, parseFileQuery(sp), true);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `fm-${run}`, nameBn: "ফাইল", nameEn: "Files", levels: [] } })).id;
  O = (await db.school.create({ data: { code: `fm2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  await db.school.update({ where: { id: S }, data: { logoUrl: key(`logo-${run}.webp`) } });
  id.uploader = (await db.user.create({ data: { schoolId: S, email: `fm-${run}@x.test` } })).id;
  await db.staff.create({ data: { schoolId: S, nameEn: `Karim ${run}`, designation: "Clerk", phone: "01711999301", userId: id.uploader } });
  id.student = (await db.student.create({ data: { schoolId: S, studentCode: `FM${run}`, nameBn: "রহিমা খাতুন", nameEn: "Rahima", dateOfBirth: new Date("2014-01-01"), gender: "FEMALE", religion: "ISLAM", admissionDate: new Date("2026-01-01"), photoUrl: key(`students/1-${run}.webp`) } })).id;
  await reg(key(`logo-${run}.webp`), "logo", 5_000);
  await reg(key(`students/1-${run}.webp`), "studentPhoto", 150_000, { uploadedById: id.uploader });
  await reg(key(`students/old-${run}.webp`), "studentPhoto", 900_000); // replaced long ago: unused
  await reg(key(`students/gone-${run}.webp`), "studentPhoto", 1_000, { deletedAt: new Date() }); // in the trash
  await reg(key(`staff/docs/1-${run}.pdf`), "staffDocument", 50_000); // a kind not asked for
  await reg(key(`students/x-${run}.webp`, O), "studentPhoto", 1_000); // another school
}, 60_000);

afterAll(async () => {
  await db.storedFile.deleteMany({ where: { schoolId: { in: [S, O] } } });
  await db.student.deleteMany({ where: { schoolId: S } });
  await db.staff.deleteMany({ where: { schoolId: S } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.deleteMany({ where: { id: { in: [S, O] } } });
});

describe("the file manager (T18.3)", () => {
  it("the visible kinds only: no trash, no other school, newest first", async () => {
    const r = await list({});
    expect(r.total).toBe(3);
    expect(r.files.map((f) => f.kind).sort()).toEqual(["logo", "studentPhoto", "studentPhoto"]);
  });

  it("where it is used, with the page's link; the uploader's name", async () => {
    const r = await list({ kind: "studentPhoto", sort: "big" });
    expect(r.files.map((f) => f.bytes)).toEqual([900_000, 150_000]);
    const used = r.files[1];
    expect(used.uses).toEqual([{ place: "studentPhoto", label: `রহিমা খাতুন (FM${run})`, href: `/admin/students/${id.student}` }]);
    expect(used.uploader).toBe(`Karim ${run}`);
    expect(r.files[0].uses).toEqual([]);
    expect((await list({ kind: "logo" })).files[0].uses).toEqual([{ place: "logo", label: "", href: "/admin/settings/school" }]);
  });

  it("used / unused", async () => {
    expect((await list({ status: "unused" })).files.map((f) => f.key)).toEqual([key(`students/old-${run}.webp`)]);
    expect((await list({ status: "used" })).total).toBe(2);
  });

  it("search: the student's name or code, the file name, the uploader", async () => {
    expect((await list({ q: "রহিমা" })).files.map((f) => f.key)).toEqual([key(`students/1-${run}.webp`)]);
    expect((await list({ q: `FM${run}` })).total).toBe(1);
    expect((await list({ q: `old-${run}` })).files.map((f) => f.key)).toEqual([key(`students/old-${run}.webp`)]);
    expect((await list({ q: `Karim ${run}` })).files.map((f) => f.key)).toEqual([key(`students/1-${run}.webp`)]);
    expect((await list({ q: "nobody-here" })).total).toBe(0);
  });

  it("a kind the person may not see is never listed, even asked for", async () => {
    expect((await list({ kind: "staffDocument" })).total).toBe(3); // falls back to the visible kinds
    expect((await listFiles(forSchool(S), S, [], parseFileQuery({}), true)).total).toBe(0);
  });
});
