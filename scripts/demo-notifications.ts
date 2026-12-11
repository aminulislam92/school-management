// npm run demo:notifications -- --school demo
//
// Development only (T14.6): made-up notifications in a test school's bells — staff ones (leave,
// application, online fee, profile change, marks time, SMS credit, notice) and, for the first three
// active students with a login (or a guardian with one), absence, fee due, result, receipt,
// notice. Running it again adds nothing (src/server/demo/notifications-demo.ts). Live server: only with --live, into a demo school (T22.1).
import { PrismaClient } from "@prisma/client";
import { fillNotificationsDemo } from "../src/server/demo/notifications-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const db = new PrismaClient();

async function main() {
  const school = await demoSchool(db, code);
  const r = await fillNotificationsDemo(school.id);
  console.log(`${school.nameBn}: ${r.added} made-up notifications added.`);
  console.log(r.families.length ? `  families: ${r.families.join(", ")}` : "  no active student (or guardian) with a login: no portal notifications.");
  console.log("বেলে দেখতে: http://demo.localhost:3000/admin (ডান ওপরে বেল) — পোর্টালে: শিক্ষার্থী/অভিভাবক লগইন করে।");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
