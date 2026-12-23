// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { AdmissionInput, admitStudent } from "./admission";
import { parseStudentListParams, type StudentScope } from "./list-query";
import { exportStudents, listFilterOptions, listSessions, listStudents, studentScope } from "./list";
import { canSeeStudent, getStudentProfile } from "./profile";
import { staffHeadCount, studentHeadCount } from "./head-count";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const year = new Date().getFullYear();

async function admit(nameBn: string, nameEn: string, sectionId: number, roll: number, phone: string, sessionId = id.session) {
  const r = await admitStudent(
    sdb(), S,
    AdmissionInput.parse({
      student: { nameBn, nameEn, dateOfBirth: "2014-03-15", gender: "MALE", religion: "ISLAM", bloodGroup: "", birthRegNo: "", presentAddress: "", permanentAddress: "", sameAddress: false, previousSchool: "", admissionDate: `${year}-01-05` },
      guardians: [{ relation: "FATHER", name: "অভিভাবক", phone, nid: "", occupation: "", isPrimary: true }],
      enrollment: { sessionId: String(sessionId), sectionId: String(sectionId), roll: String(roll), groupId: "", electiveSubjectIds: [], optionalSubjectId: "" },
    }),
    actor,
    { acceptWarnings: true },
  );
  if (!r.ok) throw new Error(`admit ${nameEn}: ${JSON.stringify(r)}`);
  return r.studentId;
}

/** Names on one page of the list, in order. */
async function names(params: Record<string, string>, scope: StudentScope = { all: true }) {
  const query = parseStudentListParams(params);
  const { viewingIds } = await listSessions(sdb(), query.sessionId);
  const r = await listStudents(sdb(), query, scope, viewingIds);
  return { names: r.rows.map((x) => x.student.nameEn), total: r.total, page: r.page, pages: r.pages };
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `List ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `list-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "তালিকা স্কুল", nameEn: "List School", eiin: "", board: "", levels: ["SECONDARY", "HIGHER_SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`list-${run}`);
  other = await make(`list2-${run}`);
  const cls = (order: number) => db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order } }).then((c) => c.id);
  id.session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, type: "SCHOOL", isCurrent: true } })).id;
  id.college = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, type: "COLLEGE", isCurrent: true } })).id; // made with the school (it has 11–12)
  id.six = await cls(9);
  id.nine = await cls(12);
  id.eleven = await cls(14);
  const science = (id.science = (await db.group.findFirstOrThrow({ where: { schoolId: S, nameEn: "Science" } })).id);
  const sec = (classId: number, name: string, groupId?: number) => db.section.create({ data: { schoolId: S, classId, name, groupId } }).then((s) => s.id);
  id.sixA = await sec(id.six, "A");
  id.sixB = await sec(id.six, "B");
  id.nineA = await sec(id.nine, "A", science);
  id.elevenA = await sec(id.eleven, "A", science);

  id.rahim = await admit("রহিম উদ্দিন", "Rahim Uddin", id.sixA, 1, "01711111111");
  id.karim = await admit("করিম", "Karim", id.sixA, 2, "01722222222");
  id.sumi = await admit("সুমি আক্তার", "Sumi Akter", id.sixA, 3, "01733333333");
  await admit("জামাল", "Jamal", id.sixB, 1, "01744444444");
  for (let i = 0; i < 27; i++) await admit("অতিরিক্ত", `Extra ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? "A" : ""}`, id.sixB, i + 2, "01755555555");
  id.nadia = await admit("নাদিয়া", "Nadia", id.nineA, 1, "01766666666");
  await admit("রফিক", "Rafiq", id.elevenA, 1, "01777777777", id.college);
  await db.student.update({ where: { id: id.karim }, data: { status: "LEFT" } });
  // two girls; Nadia is in the Science group
  await db.student.updateMany({ where: { id: { in: [id.sumi, id.nadia] } }, data: { gender: "FEMALE" } });
  await db.enrollment.updateMany({ where: { studentId: id.nadia }, data: { groupId: science } });

  // A teacher: teaches a subject in Nine A, class teacher of Six B.
  id.teacherUser = (await db.user.create({ data: { schoolId: S, email: `t-${run}@x.test` } })).id;
  id.staff = (await db.staff.create({ data: { schoolId: S, userId: id.teacherUser, nameEn: "Teacher", designation: "Teacher", phone: "01799999999" } })).id;
  id.subject = (await db.subject.create({ data: { schoolId: S, nameBn: "গণিত", nameEn: "Math", code: "109" } })).id;
  await db.teacherSubjectAssignment.create({ data: { sessionId: id.session, sectionId: id.nineA, subjectId: id.subject, staffId: id.staff } });
  await db.classTeacherAssignment.create({ data: { sessionId: id.session, sectionId: id.sixB, staffId: id.staff } });
  id.idleUser = (await db.user.create({ data: { schoolId: S, email: `t2-${run}@x.test` } })).id;
  await db.staff.create({ data: { schoolId: S, userId: id.idleUser, nameEn: "New Teacher", designation: "Teacher", phone: "01788888888", gender: "FEMALE" } });
  await db.staff.create({ data: { schoolId: S, nameEn: "Guard", designation: "Guard", phone: "01788888881", category: "STAFF", gender: "MALE" } });
  await db.staff.create({ data: { schoolId: S, nameEn: "Old Clerk", designation: "Clerk", phone: "01788888882", category: "STAFF", gender: "FEMALE", isActive: false } });
}, 120_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.teacherSubjectAssignment.deleteMany({ where: { section: where } });
    await db.classTeacherAssignment.deleteMany({ where: { section: where } });
    await db.enrollmentSubject.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.guardian.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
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

describe("student list", () => {
  it("by default: current school AND college session, active students, in class/section/roll order", async () => {
    const r = await names({});
    expect(r.total).toBe(32);
    expect(r.names.slice(0, 4)).toEqual(["Rahim Uddin", "Sumi Akter", "Jamal", "Extra A"]);
    expect((await names({ status: "ALL" })).total).toBe(33);
    expect((await names({ status: "LEFT" })).names).toEqual(["Karim"]);
    expect((await names({ sessionId: String(id.session) })).total).toBe(31); // without the college student
    expect((await names({ sessionId: String(id.college) })).names).toEqual(["Rafiq"]);
  });

  it("filters by class and section", async () => {
    expect((await names({ classId: String(id.six), sectionId: String(id.sixA), status: "ALL" })).names).toEqual(["Rahim Uddin", "Karim", "Sumi Akter"]);
    expect((await names({ classId: String(id.nine) })).names).toEqual(["Nadia"]);
    expect((await names({ classId: String(id.nine), sectionId: String(id.sixA) })).total).toBe(0); // section of another class
  });

  it("searches by name (either language, any case), Student ID, guardian phone and roll", async () => {
    expect((await names({ q: "রহিম" })).names).toEqual(["Rahim Uddin"]);
    expect((await names({ q: "rahim" })).names).toEqual(["Rahim Uddin"]);
    expect((await names({ q: `${year}-1` })).names).toEqual(["Rahim Uddin"]);
    expect((await names({ q: "০১৭৩৩-৩৩৩৩৩৩" })).names).toEqual(["Sumi Akter"]);
    expect((await names({ sectionId: String(id.sixA), q: "৩" })).names).toEqual(["Sumi Akter"]);
    expect((await names({ q: "nobody" })).total).toBe(0);
  });

  it("pages of 25; a page past the end shows the last page", async () => {
    const p1 = await names({ sectionId: String(id.sixB) });
    expect([p1.total, p1.pages, p1.names.length, p1.names[0]]).toEqual([28, 2, 25, "Jamal"]);
    const p2 = await names({ sectionId: String(id.sixB), page: "2" });
    expect([p2.page, p2.names]).toEqual([2, ["Extra Y", "Extra Z", "Extra AA"]]);
    expect((await names({ sectionId: String(id.sixB), page: "99" })).page).toBe(2);
  });

  it("another school sees none of these", async () => {
    const { viewingIds } = await listSessions(forSchool(other));
    expect((await listStudents(forSchool(other), parseStudentListParams({ status: "ALL" }), { all: true }, [...viewingIds, id.session])).total).toBe(0);
  });
});

describe("group and gender filters", () => {
  it("filters by group and by gender, and counts ছাত্র / ছাত্রী of the whole list", async () => {
    expect((await names({ groupId: String(id.science) })).names).toEqual(["Nadia", "Rafiq"]); // Rafiq: his section is Science
    expect((await names({ classId: String(id.nine), groupId: String(id.science) })).names).toEqual(["Nadia"]);
    expect((await names({ gender: "FEMALE" })).names).toEqual(["Sumi Akter", "Nadia"]);
    expect((await names({ classId: String(id.six), gender: "FEMALE" })).names).toEqual(["Sumi Akter"]);
    const query = parseStudentListParams({});
    const { viewingIds } = await listSessions(sdb(), undefined);
    expect((await listStudents(sdb(), query, { all: true }, viewingIds)).genders).toEqual({ male: 30, female: 2, other: 0 });
    expect((await listStudents(sdb(), parseStudentListParams({ gender: "MALE" }), { all: true }, viewingIds)).genders).toEqual({ male: 30, female: 0, other: 0 });
  });

  it("offers only groups students are really in, with their classes", async () => {
    const { viewingIds } = await listSessions(sdb());
    const options = await listFilterOptions(sdb(), { all: true }, viewingIds);
    expect(options.groups.map((g) => [g.id, g.classIds])).toEqual([[id.science, [id.nine, id.eleven]]]);
  });
});

describe("dashboard head count", () => {
  it("students now studying, by class, group and gender (left students out)", async () => {
    const h = await studentHeadCount(sdb());
    expect(h.total).toEqual({ male: 30, female: 2, other: 0, total: 32 });
    const six = h.rows.find((r) => r.classId === id.six)!;
    expect([six.male, six.female, six.groups]).toEqual([29, 1, []]);
    const nine = h.rows.find((r) => r.classId === id.nine)!;
    expect(nine.groups).toEqual([{ groupId: id.science, male: 0, female: 1, other: 0, total: 1 }]);
    expect(h.rows.map((r) => r.classId)).toEqual([id.six, id.nine, id.eleven]); // the school's class order
  });

  it("active teachers and staff by gender; a switched-off one is left out", async () => {
    expect(await staffHeadCount(sdb())).toEqual({
      teachers: { male: 0, female: 1, blank: 2, total: 3 }, // + the admin made with the school (no gender yet)
      staff: { male: 1, female: 0, blank: 0, total: 1 },
    });
  });
});

describe("teachers see only their own classes and sections", () => {
  const scopeOf = async (userId: number, roles: ("TEACHER" | "CLASS_TEACHER" | "OFFICE_STAFF")[]) =>
    studentScope(sdb(), { id: userId, roles }, (await listSessions(sdb())).viewingIds);

  it("office staff: everyone", async () => {
    expect(await scopeOf(actor, ["OFFICE_STAFF"])).toEqual({ all: true });
  });

  it("teacher + class teacher: the class they teach in (Nine) and the section they lead (Six B)", async () => {
    const scope = await scopeOf(id.teacherUser, ["TEACHER", "CLASS_TEACHER"]);
    const r = await names({}, scope);
    expect(r.total).toBe(29);
    expect(r.names).not.toContain("Rahim Uddin");
    expect((await names({ q: "রহিম" }, scope)).total).toBe(0); // search can't reach past the limit
    expect((await names({ classId: String(id.nine) }, scope)).names).toEqual(["Nadia"]);

    const options = await listFilterOptions(sdb(), scope);
    expect(options.classes.map((c) => c.id)).toEqual([id.six, id.nine]);
    expect(options.sections.map((s) => s.id)).toEqual([id.sixB, id.nineA]);
  });

  it("only TEACHER: just the class they teach in", async () => {
    expect((await names({}, await scopeOf(id.teacherUser, ["TEACHER"]))).names).toEqual(["Nadia"]);
  });

  it("no assignments yet, or not in that session: nothing", async () => {
    const idle = await scopeOf(id.idleUser, ["TEACHER", "CLASS_TEACHER"]);
    expect((await names({}, idle)).total).toBe(0);
    expect(await listFilterOptions(sdb(), idle)).toEqual({ classes: [], sections: [], groups: [] });
    const collegeOnly = await studentScope(sdb(), { id: id.teacherUser, roles: ["TEACHER", "CLASS_TEACHER"] }, [id.college]);
    expect(collegeOnly).toEqual({ all: false, classIds: [], sectionIds: [] });
  });
});

describe("Excel export", () => {
  it("all matching students, not one page; same filters and teacher limits as the list", async () => {
    const { viewingIds } = await listSessions(sdb());
    const all = await exportStudents(sdb(), parseStudentListParams({ sectionId: String(id.sixB) }), { all: true }, viewingIds);
    expect([all.total, all.rows.length, all.truncated]).toEqual([28, 28, false]);
    expect(all.rows[0].student.guardians[0].guardian.phone).toBe("01744444444");
    const teacher = await studentScope(sdb(), { id: id.teacherUser, roles: ["TEACHER"] }, viewingIds);
    expect((await exportStudents(sdb(), parseStudentListParams({ status: "ALL" }), teacher, viewingIds)).rows.map((r) => r.student.nameEn)).toEqual(["Nadia"]);
  });
});

describe("student profile", () => {
  it("has the details, guardians, brothers/sisters and enrollments", async () => {
    // Karim's family: link him to Rahim's father too.
    const father = await db.studentGuardian.findFirstOrThrow({ where: { studentId: id.rahim } });
    await db.studentGuardian.create({ data: { studentId: id.karim, guardianId: father.guardianId, relation: "FATHER", isPrimary: false } });

    const p = await getStudentProfile(sdb(), id.rahim);
    expect(p && [p.studentCode, p.nameEn, p.dateOfBirth, p.admissionDate]).toEqual([`${year}-0001`, "Rahim Uddin", "2014-03-15", `${year}-01-05`]);
    expect(p?.guardians.map((g) => [g.relation, g.isPrimary, g.phone])).toEqual([["FATHER", true, "01711111111"]]);
    expect(p?.siblings.map((x) => [x.nameEn, x.status])).toEqual([["Karim", "LEFT"]]);
    expect(p?.enrollments.map((e) => [e.section, e.roll, e.isCurrent])).toEqual([["A", 1, true]]);
  });

  it("4th subject is shown apart from the other electives", async () => {
    const e = await db.enrollment.findFirstOrThrow({ where: { studentId: id.nadia } });
    const bio = await db.subject.create({ data: { schoolId: S, nameBn: "জীববিজ্ঞান", nameEn: "Biology", code: "138" } });
    await db.enrollmentSubject.createMany({ data: [{ schoolId: S, enrollmentId: e.id, subjectId: bio.id }, { schoolId: S, enrollmentId: e.id, subjectId: id.subject }] });
    await db.enrollment.update({ where: { id: e.id }, data: { optionalSubjectId: id.subject } });
    const p = await getStudentProfile(sdb(), id.nadia);
    expect(p?.enrollments[0].fourth?.nameEn).toBe("Math");
    expect(p?.enrollments[0].electives.map((x) => x.nameEn)).toEqual(["Biology"]);
  });

  it("another school can't open it", async () => {
    expect(await getStudentProfile(forSchool(other), id.rahim)).toBeNull();
  });

  it("teachers open only their own students' profiles", async () => {
    const teacher = { id: id.teacherUser, roles: ["TEACHER", "CLASS_TEACHER"] as const };
    expect(await canSeeStudent(sdb(), teacher, id.nadia)).toBe(true); // Nine A: teaches there
    expect(await canSeeStudent(sdb(), teacher, id.rahim)).toBe(false); // Six A: not theirs
    expect(await canSeeStudent(sdb(), { id: id.teacherUser, roles: ["CLASS_TEACHER"] }, id.nadia)).toBe(false);
    expect(await canSeeStudent(sdb(), { id: id.idleUser, roles: ["TEACHER"] }, id.nadia)).toBe(false);
    expect(await canSeeStudent(sdb(), { id: actor, roles: ["OFFICE_STAFF"] }, id.rahim)).toBe(true);
  });
});
