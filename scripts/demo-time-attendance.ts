// npm run demo:time-attendance -- --school demo
//
// Development only (T23.9): made-up time attendance for a test school — everyone's PIN, two
// machines (the gate online, the office silent), most people enrolled, the last 10 school days'
// punches (some late, a few missing, one unknown PIN, one staff card) and the days counted
// (src/server/demo/time-attendance-demo.ts). Running it again adds nothing. No SMS.
// Live server: only with --live, into a demo school (T22.1).
import { PrismaClient } from "@prisma/client";
import { fillTimeAttendanceDemo } from "../src/server/demo/time-attendance-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const db = new PrismaClient();

async function main() {
  const school = await demoSchool(db, code);
  const r = await fillTimeAttendanceDemo(school.id, new Date());
  if (r.punches === 0 && r.devices === 0) {
    console.log(`${school.nameBn}: কিছু যোগ হয়নি — ডেমো আগেই চালানো হয়েছে।`);
    return;
  }
  console.log(`${school.nameBn}: ${r.pins}টি নতুন PIN, ${r.devices}টি মেশিন, ${r.enrolled} জনের নিবন্ধন, ${r.punches}টি পাঞ্চ, ${r.staffDays}টি স্টাফ-দিন, ${r.studentDays}টি শিক্ষার্থী-দিন।`);
  console.log("দেখতে: http://demo.localhost:3000/admin/time-attendance — স্টাফের দিন, শিক্ষার্থীর দিন, মাসিক, মেশিন, মেশিনে কে কে");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
