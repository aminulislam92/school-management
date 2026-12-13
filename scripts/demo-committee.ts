// npm run demo:committee -- --school demo
//
// Development only: a managing committee of nine for a test school's website (the president,
// the headmaster as member secretary, guardian, teacher and donor members — src/server/demo/committee-demo.ts).
// A school that already has members is left alone. On the live server: only with --live, into a
// demo school (scripts/demo-target.ts).
import { PrismaClient } from "@prisma/client";
import { fillCommitteeDemo } from "../src/server/demo/committee-demo";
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
  const r = await fillCommitteeDemo(school.id, admin.id);
  if (r.skipped) console.log(`${school.nameBn}: কমিটিতে আগে থেকেই সদস্য আছে, কিছু যোগ করা হয়নি।`);
  else console.log(`${school.nameBn}: ম্যানেজিং কমিটিতে ${r.members} জন সদস্য যোগ হয়েছে।`);
  console.log("দেখতে: http://demo.localhost:3000/committee — অ্যাডমিন: /admin/settings/website/committee");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
