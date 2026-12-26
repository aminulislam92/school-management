// npm run test:db — T2.22: the students' photos as a ZIP: named by roll and name, the board's
// square under 100 KB, who has no photo in a CSV, a teacher's own classes only.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTranslator } from "next-intl";
import bn from "../../../messages/bn.json";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { AdmissionInput, admitStudent } from "./admission";
import { photoCounts, studentPhotoZip } from "./photo-zip";

// next-intl/server works only inside a Next request: the test gives the Bangla words itself
vi.mock("next-intl/server", () => ({
  getLocale: async () => "bn",
  getTranslations: async (namespace: string) => createTranslator({ locale: "bn", messages: bn, namespace: namespace as never }),
}));

const run = Date.now().toString(36);
let S: number;
let planId: number;
let actor: number;
let admin: { id: number; roles: ("ADMIN" | "TEACHER")[] };
let dir: string;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const year = new Date().getFullYear();

async function admit(nameBn: string, nameEn: string, sectionId: number, roll: number) {
  const session = await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } });
  const r = await admitStudent(sdb(), S, AdmissionInput.parse({
    student: { nameBn, nameEn, dateOfBirth: "2011-03-15", gender: "MALE", religion: "ISLAM", bloodGroup: "", birthRegNo: "", presentAddress: "মিরপুর", permanentAddress: "", sameAddress: true, previousSchool: "", admissionDate: `${year}-01-05` },
    guardians: [{ relation: "FATHER", name: "অভিভাবক", phone: "01711111111", nid: "", occupation: "", isPrimary: true }],
    enrollment: { sessionId: String(session.id), sectionId: String(sectionId), roll: String(roll), groupId: "", electiveSubjectIds: [], optionalSubjectId: "" },
  }), actor, { acceptWarnings: true });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.studentId;
}
const photo = async (studentId: number) => {
  const key = `schools/${S}/students/${studentId}-${run}.webp`;
  await getFileStore().put(key, await sharp({ create: { width: 300, height: 400, channels: 3, background: "#3366cc" } }).webp().toBuffer());
  await db.student.update({ where: { id: studentId }, data: { photoUrl: key } });
};

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "photo-zip-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  planId = (await db.plan.create({ data: { name: `PZ ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `pz-${run}@x.test` } })).id;
  const r = await createSchool(NewSchoolInput.parse({
    code: `pz-${run}`, nameBn: "ছবি স্কুল", nameEn: "Photo School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
    district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `pz-${run}@x.test`, adminPhone: "",
  }), actor);
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  admin = { id: (await db.user.findFirstOrThrow({ where: { schoolId: S } })).id, roles: ["ADMIN"] };
  const nine = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 12 } })).id;
  id.nine = nine;
  const humanities = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Humanities" } })).id;
  id.nineA = (await db.section.create({ data: { schoolId: S, classId: nine, name: "ক", groupId: humanities } })).id; // a group-section fixes the group
  id.rahim = await admit("মো. রহিম উদ্দিন", "Md. Rahim Uddin", id.nineA, 5);
  id.karim1 = await admit("করিম", "Karim", id.nineA, 12);
  id.sumi = await admit("সুমি", "Sumi", id.nineA, 7);
  await db.student.update({ where: { id: id.sumi }, data: { nameEn: "" } }); // an old record with no English name
  id.none = await admit("ছবি নেই", "No Photo", id.nineA, 9);
  for (const s of [id.rahim, id.karim1, id.sumi]) await photo(s);
}, 120_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.enrollment.deleteMany({ where });
  await db.studentGuardian.deleteMany({ where: { student: where } });
  await db.guardian.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.storedFile.deleteMany({ where });
  for (const m of ["schoolCounter", "section", "auditLog", "subscription", "academicSession", "smsTemplate", "leaveType", "feeType", "group", "schoolSetting"] as const) await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.staff.deleteMany({ where }); // the first admin's staff record (createSchool)
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("the students' photos as a ZIP (T2.22)", () => {
  it("counts for the button", async () => {
    expect(await photoCounts(sdb(), admin, { classId: String(id.nine) })).toEqual({ total: 4, withPhoto: 3, missing: 1, tooMany: false });
  });

  it("named by roll and name, the board's square under 100 KB, who has none in a CSV; audited", async () => {
    const r = await studentPhotoZip(sdb(), { id: S }, admin, { classId: String(id.nine), sectionId: String(id.nineA) }, "board");
    if (!r.ok) throw new Error(r.error);
    expect(r.fileName).toMatch(/^নবম শ্রেণি - ক - .+ - ছবি\.zip$/);
    expect([r.photos, r.missing]).toEqual([3, 1]);
    const file = path.join(dir, "t.zip");
    await writeFile(file, r.zip);
    const out = execFileSync("python3", ["-c", [
      "import sys,zipfile,io", "z=zipfile.ZipFile(sys.argv[1])", "print(z.testzip())", "print('|'.join(z.namelist()))",
      "d=z.read(z.namelist()[0]); print(len(d) < 100*1024, d[:2].hex())",
      "print(z.read('ছবি নেই.csv').decode('utf-8-sig').splitlines()[1])",
    ].join("\n"), file]).toString().split("\n");
    expect(out[0]).toBe("None");
    expect(out[1]).toBe("05 - MD. RAHIM UDDIN.jpg|07 - সুমি.jpg|12 - KARIM.jpg|ছবি নেই.csv");
    expect(out[2]).toBe("True ffd8"); // a JPG
    expect(out[3]).toMatch(/^নবম শ্রেণি,ক,9,ছবি নেই,/);
    const meta = await sharp(Buffer.from(execFileSync("python3", ["-c", "import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read('05 - MD. RAHIM UDDIN.jpg'))", file]))).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([300, 300, "jpeg"]); // the board's size
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "StudentPhoto", action: "EXPORT" } })).toBe(1);
  });

  it("as it is: 300×400; a teacher with no class of theirs gets nobody", async () => {
    const r = await studentPhotoZip(sdb(), { id: S }, admin, { classId: String(id.nine) }, "asIs");
    if (!r.ok) throw new Error(r.error);
    const file = path.join(dir, "u.zip");
    await writeFile(file, r.zip);
    const meta = await sharp(Buffer.from(execFileSync("python3", ["-c", "import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read('05 - MD. RAHIM UDDIN.jpg'))", file]))).metadata();
    expect([meta.width, meta.height]).toEqual([300, 400]);
    expect(await studentPhotoZip(sdb(), { id: S }, { id: actor, roles: ["TEACHER"] }, { classId: String(id.nine) }, "board")).toEqual({ ok: false, error: "none" });
  });
});
