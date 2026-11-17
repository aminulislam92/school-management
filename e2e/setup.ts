// The browser tests' own school (T7.1, T7.2): `npm run e2e:setup`, or by Playwright's global
// setup. Makes a fresh school "e2e" (http://e2e.localhost:3000) with what the two journeys need,
// and writes the logins and ids to e2e/.state.json for the tests. A school "e2e" left by an
// earlier run is closed and renamed (its data stays; nothing is ever deleted). Never touches the
// demo school or any other one. Development and CI only.
//   - every plan module; no weekly day off (attendance any day); students may log in and see fees;
//     no automatic SMS
//   - Class Six, section ক; Bangla (101, 100 marks written) for the class; a monthly fee of ৳500
//   - a session from January this year to December next year, so there are always months to
//     take in advance at the fee desk (no invoice job needed)
//   - an admin, and a teacher of section ক's Bangla; an exam with Bangla
//   - one student already studying (roll 1) with their own login
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { PLAN_FEATURES } from "../src/server/super/plan-schema";
import { NewSchoolInput } from "../src/server/super/school-schema";
import { createSchool } from "../src/server/super/schools";

export const E2E_CODE = "e2e";
const PASSWORD = process.env.E2E_PASSWORD ?? "E2e-Pass-2026!";
const STATE = path.join(process.cwd(), "e2e", ".state.json");

async function main() {
  if (process.env.NODE_ENV === "production" && !process.env.CI) throw new Error("e2e setup is for development and CI only");
  const run = Date.now().toString(36);
  const hash = await bcrypt.hash(PASSWORD, 10);

  // an earlier run's school: closed and out of the way
  const old = await db.school.findUnique({ where: { code: E2E_CODE }, select: { id: true } });
  if (old) await db.school.update({ where: { id: old.id }, data: { code: `e2e-old-${old.id}`, status: "CLOSED" } });

  const plan = await db.plan.create({ data: { name: `E2E ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 1000, features: [...PLAN_FEATURES] } });
  const actor = await db.user.create({ data: { email: `e2e-actor-${run}@x.test` } });
  const r = await createSchool(
    NewSchoolInput.parse({
      code: E2E_CODE, nameBn: "ই-টু-ই বিদ্যালয়", nameEn: "E2E School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(plan.id), trialDays: "30", adminNameEn: "E2E Admin", adminNameBn: "", adminEmail: "admin@e2e.test", adminPhone: "",
    }),
    actor.id,
  );
  if (!r.ok) throw new Error(`createSchool: ${JSON.stringify(r)}`);
  const S = r.schoolId;

  await db.user.updateMany({ where: { schoolId: S, email: "admin@e2e.test" }, data: { passwordHash: hash, mustChangePassword: false } });
  await db.schoolSetting.update({
    where: { schoolId: S },
    data: { weeklyHolidays: [], studentLoginFromOrder: 1, studentCanSeeFees: true, smsOnAbsent: false, smsOnPayment: false, smsOnResult: false, smsOnMarksRequest: false },
  });
  const year = new Date().getFullYear();
  const session = await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } });
  await db.academicSession.update({ where: { id: session.id }, data: { startDate: new Date(`${year}-01-01`), endDate: new Date(`${year + 1}-12-31`) } });
  const six = await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } });
  const section = await db.section.create({ data: { schoolId: S, classId: six.id, name: "ক" } });
  const bangla = await db.subject.create({ data: { schoolId: S, code: "101", nameBn: "বাংলা", nameEn: "Bangla" } });
  await db.classSubject.create({ data: { classId: six.id, subjectId: bangla.id, type: "COMPULSORY", writtenFull: 100, writtenPass: 33 } });
  const monthly = await db.feeType.findFirstOrThrow({ where: { schoolId: S, frequency: "MONTHLY" } });
  await db.feeStructure.create({ data: { schoolId: S, sessionId: session.id, classId: six.id, feeTypeId: monthly.id, amount: "500" } });

  const exam = await db.exam.create({ data: { schoolId: S, sessionId: session.id, name: "ই-টু-ই পরীক্ষা", type: "CLASS_TEST" } });
  await db.examClass.create({ data: { examId: exam.id, classId: six.id } });
  const examSubject = await db.examSubject.create({ data: { examId: exam.id, classId: six.id, subjectId: bangla.id, writtenFull: 100, writtenPass: 33 } });

  const teacherUser = await db.user.create({
    data: { schoolId: S, email: "teacher@e2e.test", passwordHash: hash, mustChangePassword: false, roles: { create: [{ role: "TEACHER" }] } },
  });
  const teacher = await db.staff.create({ data: { schoolId: S, userId: teacherUser.id, nameEn: "E2E Teacher", nameBn: "ই-টু-ই শিক্ষক", designation: "Assistant Teacher", phone: "01799000001" } });
  await db.teacherSubjectAssignment.create({ data: { sessionId: session.id, sectionId: section.id, subjectId: bangla.id, staffId: teacher.id } });

  // a student already studying, with their own login (a code outside the school's own numbering)
  const studentCode = "1999-0001";
  const studentUser = await db.user.create({ data: { schoolId: S, username: studentCode, passwordHash: hash, mustChangePassword: false, roles: { create: [{ role: "STUDENT" }] } } });
  const student = await db.student.create({
    data: { schoolId: S, studentCode, nameBn: "সুমাইয়া আক্তার", nameEn: "Sumaiya Akter", dateOfBirth: new Date("2014-03-01"), gender: "FEMALE", religion: "ISLAM", admissionDate: new Date(`${year}-01-05`), userId: studentUser.id },
  });
  const enrollment = await db.enrollment.create({ data: { schoolId: S, studentId: student.id, sessionId: session.id, classId: six.id, sectionId: section.id, roll: 1 } });

  const state = {
    baseURL: `http://${E2E_CODE}.localhost:3000`,
    password: PASSWORD,
    admin: "admin@e2e.test",
    teacher: "teacher@e2e.test",
    sessionId: session.id, classId: six.id, sectionId: section.id, examId: exam.id, examSubjectId: examSubject.id,
    student: { code: studentCode, enrollmentId: enrollment.id },
  };
  mkdirSync(path.dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(state, null, 2));
  console.log(`E2E school ready: ${state.baseURL} (state in e2e/.state.json)`);
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
