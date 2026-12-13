// npm run demo:routine -- --school demo
//
// Development only: a weekly class routine for every active section that has none yet (7 periods of
// 40 minutes, a 20-minute break after the 4th; morning shift from 08:00, day shift from 12:30), each
// subject with one teacher (saved as the section's subject teacher) and a class teacher where there
// is none, through the real rules (src/server/demo/routine-demo.ts). Sections with a routine are
// left alone. Live server: only with --live, into a demo school (T22.1).
import { PrismaClient } from "@prisma/client";
import { fillRoutineDemo } from "../src/server/demo/routine-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const db = new PrismaClient();

async function main() {
  const school = await demoSchool(db, code);
  const admin = await db.user.findFirst({ where: { schoolId: school.id, isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin login.");
  const r = await fillRoutineDemo(school.id, admin.id);
  if (r.sections === 0) {
    console.log(`${school.nameBn}: কিছু যোগ হয়নি — সব সেকশনের রুটিন আগেই আছে, বা শ্রেণিতে বিষয় নেই (${r.skipped}টি সেকশন বাদ)।`);
    return;
  }
  console.log(`${school.nameBn}: ${r.sections}টি সেকশনের রুটিন (${r.periods}টি পিরিয়ড), ${r.assigned}টি বিষয়ে শিক্ষক, ${r.classTeachers}টি শ্রেণিশিক্ষক; শিক্ষক ব্যস্ত থাকায় খালি ${r.noTeacher}টি পিরিয়ড।`);
  console.log("দেখতে: http://demo.localhost:3000/admin/academic/routine");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
