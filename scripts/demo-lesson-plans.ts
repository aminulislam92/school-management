// npm run demo:lesson-plans -- --school demo
//
// Development only (T15.8): made-up class plans (last week, this week, a few for next week) and
// homework (with the teacher's ticks) for a test school's teachers' subjects this year. Running it
// again adds nothing (src/server/demo/lesson-plans-demo.ts). Live server: only with --live, into a demo school (T22.1). Teachers' subjects come first: academic setup → teachers.
import { PrismaClient } from "@prisma/client";
import { toDhakaYmd } from "../src/lib/dates";
import { fillLessonPlansDemo } from "../src/server/demo/lesson-plans-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const db = new PrismaClient();

async function main() {
  const school = await demoSchool(db, code);
  const r = await fillLessonPlansDemo(school.id, toDhakaYmd(new Date()));
  console.log(`${school.nameBn} (${r.mode === "WEEKLY" ? "সাপ্তাহিক" : "দৈনিক"}): ${r.plans}টি পাঠ পরিকল্পনা, ${r.homework}টি হোমওয়ার্ক, ${r.checks}টি জমার টিক যোগ হয়েছে।`);
  if (r.plans === 0 && r.homework === 0) console.log("  কিছু যোগ হয়নি: আগেই চালানো হয়েছে, অথবা এ বছর কোনো শিক্ষকের বিষয় দেওয়া নেই (শিক্ষাবিষয়ক সেটআপ → শিক্ষক)।");
  console.log("দেখতে: http://demo.localhost:3000/admin/lesson-plans — হোমওয়ার্ক: /admin/homework — পোর্টাল: /portal/homework");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
