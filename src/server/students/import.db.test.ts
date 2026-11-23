// npm run test:db — students from a list (CSV / Excel): check first, then admit them all.
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { addClassSubject, ClassSubjectInput, saveElectiveRule } from "@/server/academic/class-subjects";
import { createSubject, NewSubjectInput } from "@/server/academic/subjects";
import { importTemplateCsv, importTemplateXlsx } from "./import-template";
import { checkImport, readImportFile, runImport } from "./import";
import { admitStudent } from "./admission";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

const HEAD = "শিক্ষার্থীর নাম (বাংলা)*,Name (English)*,শ্রেণি*,শাখা*,রোল*,গ্রুপ,৪র্থ বিষয়,ঐচ্ছিক বিষয়,জন্ম তারিখ*,লিঙ্গ*,ধর্ম*,পিতার নাম*,মাতার নাম*,অভিভাবকের মোবাইল*,মোবাইলটা কার*,অন্য অভিভাবকের নাম,অন্য অভিভাবকের সম্পর্ক,জন্ম নিবন্ধন নং,রক্তের গ্রুপ,বর্তমান ঠিকানা,স্থায়ী ঠিকানা,ভর্তির তারিখ";
const csv = (...lines: string[]) => new TextEncoder().encode(`\uFEFF${HEAD}\r\n${lines.join("\r\n")}\r\n`).buffer as ArrayBuffer;
const rowsOf = async (data: ArrayBuffer, name = "list.csv") => {
  const r = await readImportFile(name, data);
  if (!r.ok) throw new Error(r.error);
  return r.rows;
};
// Rakib (science, 4th Higher Math → Biology is his main), his sister Sumaiya (same mobile), Priyanka (an uncle's mobile)
const RAKIB = "মোঃ রাকিব হাসান,Md. Rakib Hasan,নবম শ্রেণি,ক,1,বিজ্ঞান,126,,15/03/2011,ছেলে,ইসলাম,মোঃ আব্দুল করিম,রহিমা খাতুন,1712345678,পিতা,,,20110000000000123,B+,\"চরপাড়া, জামালপুর\",,01/01/2026";
const SUMAIYA = "সুমাইয়া আক্তার,Sumaiya Akter,নবম শ্রেণি,খ,2,মানবিক,134,,22/07/2011,মেয়ে,ইসলাম,মোঃ আব্দুল করিম,রহিমা খাতুন,01712345678,বাবা,,,,,,,";
const PRIYANKA = "প্রিয়াংকা রানী দাস,Priyanka Rani Das,দশম শ্রেণি,ক,5,মানবিক,,,09/11/2010,মেয়ে,হিন্দু,সুবল চন্দ্র দাস,মিনতি রানী দাস,01811223344,অন্য,বিপুল চন্দ্র দাস,চাচা,,O+,,,";

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Imp ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `imp-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ভর্তি স্কুল", nameEn: "Admission School", eiin: "", board: "", levels: ["SECONDARY", "HIGHER_SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`imp-${run}`);
  other = await make(`imp2-${run}`);
  const cls = (order: number, schoolId = S) => db.schoolClass.findFirstOrThrow({ where: { schoolId, order } }).then((c) => c.id);
  id.session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  id.six = await cls(9);
  id.nine = await cls(12);
  id.eleven = await cls(14);
  id.science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" } })).id;
  id.humanities = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Humanities" } })).id;
  const sec = (classId: number, name: string, extra = {}) => db.section.create({ data: { schoolId: S, classId, name, ...extra } }).then((s) => s.id);
  id.nineKa = await sec(id.nine, "ক");
  id.nineKha = await sec(id.nine, "খ");
  id.ten = await cls(13);
  id.tenKa = await sec(id.ten, "ক");
  // Science electives in Class Nine: Biology and Higher Math (4th-subject candidates).
  const subject = async (code: string, nameEn: string) => {
    await createSubject(sdb(), S, NewSubjectInput.parse({ kind: "SINGLE", nameBn: nameEn, nameEn, code, religion: "" }), actor);
    return (await db.subject.findFirstOrThrow({ where: { schoolId: S, code } })).id;
  };
  id.biology = await subject("138", "Biology");
  id.higherMath = await subject("126", "Higher Math");
  id.agri = await subject("134", "Agriculture");
  const homeScience = await subject("151", "Home Science");
  await addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(id.nine), subjectId: String(homeScience), groupId: String(id.science), type: "OPTIONAL", fourthOnly: "on", writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);
  for (const [subjectId, groupId] of [[id.biology, id.science], [id.higherMath, id.science], [id.agri, id.humanities]]) {
    await addClassSubject(sdb(), S, ClassSubjectInput.parse({ classId: String(id.nine), subjectId: String(subjectId), groupId: String(groupId), type: "OPTIONAL", writtenFull: "100", writtenPass: "", mcqFull: "", mcqPass: "", practicalFull: "", practicalPass: "", sortOrder: "" }), actor);
  }
  await saveElectiveRule(sdb(), S, { classId: id.nine, groupId: id.science, pick: 2, fourthRequired: true }, actor);
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.enrollmentSubject.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.guardian.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.electiveRule.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.staff.deleteMany({ where });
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

describe("students from a list", () => {
  it("checks every row and says what is wrong in which column — nothing saved", async () => {
    const bad = [
      "রাকিব,Rakib,অষ্টম,ক,1,,,,15/03/2011,ছেলে,ইসলাম,করিম,রহিমা,01712345678,পিতা,,,,,,,", // no such class in this file's school? (Class Eight exists: no such section)
      "Rakib,রাকিব,নবম শ্রেণি,গ,x,বিজ্ঞান,999,,31/02/2011,boy?,ইসলাম,করিম,রহিমা,12345,চাচা,,,2.01101E+16,C+,,,",
      "সাকিব,Sakib,নবম শ্রেণি,ক,3,বিজ্ঞান,151,,01/01/2011,ছেলে,ইসলাম,করিম,রহিমা,01912345678,অন্য,,,,,,,", // Home Science 4th: Biology is the main one (the board's rule) / no other guardian's name
      RAKIB,
      RAKIB.replace(",1,বিজ্ঞান", ",1,বিজ্ঞান").replace("20110000000000123", "20110000000000999"), // the same roll again in the file
    ];
    const c = await checkImport(sdb(), id.session, await rowsOf(csv(...bad)));
    const by = (line: number) => Object.fromEntries(c.rows.find((r) => r.line === line)!.problems.map((p) => [p.column, p.code]));
    expect(by(2)).toEqual({ section: "sectionUnknown" });
    expect(by(3)).toMatchObject({ nameBn: "nameBnScript", nameEn: "nameEnScript", section: "sectionUnknown", fourth: "subjectUnknown", dateOfBirth: "date", gender: "gender", phone: "phone", phoneOf: "relation", birthRegNo: "excelNumber", bloodGroup: "bloodGroup" });
    expect(by(4)).toEqual({ otherGuardian: "required", otherRelation: "required" }); // electives worked out: Home Science + Biology
    expect(by(5)).toEqual({});
    expect(by(6)).toEqual({ roll: "rollTwice:5" });
    expect(c.ready.map((r) => r.line)).toEqual([5]);
    expect(await db.student.count({ where: { schoolId: S } })).toBe(0);
    // the same list on another school's session: refused as a whole
    expect((await checkImport(forSchool(other), id.session, await rowsOf(csv(RAKIB)))).formProblem).toBe("session");
  });

  it("all right: admits them all — Student IDs, guardians (brother and sister share one), parents' names, electives", async () => {
    const rows = await rowsOf(csv(RAKIB, SUMAIYA, PRIYANKA));
    const r = await runImport(sdb(), S, id.session, rows, actor);
    if (!r.ok) throw new Error(JSON.stringify(r.check.rows));
    expect(r.created.map((x) => [x.line, x.studentCode])).toEqual([[2, "2026-0001"], [3, "2026-0002"], [4, "2026-0003"]]);
    const students = await db.student.findMany({
      where: { schoolId: S }, orderBy: { id: "asc" },
      include: { guardians: { include: { guardian: true } }, enrollments: { include: { electives: true } } },
    });
    const [rakib, sumaiya, priyanka] = students;
    expect([rakib.fatherName, rakib.motherName, rakib.birthRegNo, rakib.bloodGroup, rakib.dateOfBirth.toISOString().slice(0, 10), rakib.presentAddress]).toEqual(["মোঃ আব্দুল করিম", "রহিমা খাতুন", "20110000000000123", "B_POS", "2011-03-15", "চরপাড়া, জামালপুর"]);
    expect(rakib.guardians.map((g) => [g.relation, g.isPrimary, g.guardian.name, g.guardian.phone])).toEqual([["FATHER", true, "মোঃ আব্দুল করিম", "01712345678"]]);
    expect(sumaiya.guardians[0].guardianId).toBe(rakib.guardians[0].guardianId); // one guardian, two children
    expect(priyanka.guardians.map((g) => [g.relation, g.relationLabel, g.guardian.name])).toEqual([["OTHER", "চাচা", "বিপুল চন্দ্র দাস"]]);
    expect([priyanka.fatherName, priyanka.motherName]).toEqual(["সুবল চন্দ্র দাস", "মিনতি রানী দাস"]);
    const e = rakib.enrollments[0];
    expect([e.sectionId, e.roll, e.groupId, e.optionalSubjectId]).toEqual([id.nineKa, 1, id.science, id.higherMath]);
    expect(e.electives.map((s) => s.subjectId).sort()).toEqual([id.biology, id.higherMath].sort()); // Biology worked out
    expect([sumaiya.enrollments[0].groupId, sumaiya.enrollments[0].optionalSubjectId]).toEqual([id.humanities, id.agri]);
    // the same file again: every row is now "roll taken", nothing doubled
    const again = await runImport(sdb(), S, id.session, rows, actor);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.check.rows.map((x) => x.problems.map((p) => p.code))).toEqual([["rollTaken", "birthRegTaken:2026-0001"], ["rollTaken"], ["rollTaken"]]);
    expect(await db.student.count({ where: { schoolId: S } })).toBe(3);
  });

  it("reads the Excel template filled in (dates as Excel dates, numbers as numbers), and the CSV template's header", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(new Uint8Array(await importTemplateXlsx(sdb(), true, ["how", "to"])).buffer);
    const ws = wb.worksheets[0];
    expect(wb.worksheets.map((w) => w.name)).toEqual(["শিক্ষার্থী", "নির্দেশনা"]);
    ws.getRow(2).values = ["তানভীর আহমেদ", "Tanvir Ahmed", "দশম শ্রেণি", "ক", 9, "বিজ্ঞান", "", "", new Date(Date.UTC(2010, 0, 20)), "ছেলে", "ইসলাম", "আহমেদ আলী", "নাসরিন বেগম", 1555123456, "মাতা"];
    const file = await wb.xlsx.writeBuffer();
    const c = await checkImport(sdb(), id.session, await rowsOf(file as ArrayBuffer, "list.xlsx"));
    expect(c.rows.map((r) => r.problems)).toEqual([[]]);
    expect(c.ready[0].input.student.dateOfBirth).toBe("2010-01-20");
    expect(c.ready[0].input.guardians[0]).toMatchObject({ relation: "MOTHER", name: "নাসরিন বেগম", phone: "01555123456" });
    expect(Buffer.from(importTemplateCsv(true)).toString("utf8")).toMatch(/^\uFEFFশিক্ষার্থীর নাম \(বাংলা\)\*,Name \(English\)\*,শ্রেণি\*/);
  });
});

describe("religion subjects", () => {
  it("a student whose religion has no religion subject in the class: a warning on the list (still admitted) and on the form", async () => {
    const islam = (await createSubject(sdb(), S, NewSubjectInput.parse({ kind: "SINGLE", nameBn: "ইসলাম শিক্ষা", nameEn: "Islam", code: "111", religion: "ISLAM" }), actor), (await db.subject.findFirstOrThrow({ where: { schoolId: S, code: "111" } })).id);
    await db.classSubject.create({ data: { classId: id.ten, subjectId: islam, type: "RELIGION", writtenFull: 100, writtenPass: 33 } });
    const hindu = "অনিক দাস,Anik Das,দশম শ্রেণি,ক,40,মানবিক,,,01/01/2010,ছেলে,হিন্দু,সুবল দাস,মিনতি দাস,01922334455,পিতা,,,,,,,";
    const muslim = "রফিক,Rafiq,দশম শ্রেণি,ক,41,মানবিক,,,01/01/2010,ছেলে,ইসলাম,করিম,রহিমা,01922334466,পিতা,,,,,,,";
    const c = await checkImport(sdb(), id.session, await rowsOf(csv(hindu, muslim)));
    expect(c.rows.map((r) => [r.problems, r.warnings])).toEqual([[[], ["noReligionSubject"]], [[], []]]);
    expect(c.ready).toHaveLength(2); // a warning doesn't stop the list
    // the admission form asks first
    const input = c.ready[0].input;
    expect(await admitStudent(sdb(), S, input, actor)).toEqual({ ok: false, errors: {}, warnings: ["noReligionSubject"] });
  });
});
