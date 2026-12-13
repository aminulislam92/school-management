// npm run demo:notices -- --school demo
//
// Development only: made-up notices for a test school — published over the last two weeks, for
// everyone (most on the website too), staff, families and one class; one with a PDF; one draft
// (src/server/demo/notices-demo.ts). Running it again adds nothing.
// Live server: only with --live, into a demo school (T22.1).
import { PrismaClient } from "@prisma/client";
import { fillNoticesDemo } from "../src/server/demo/notices-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const db = new PrismaClient();

async function main() {
  const school = await demoSchool(db, code);
  const r = await fillNoticesDemo(school.id, new Date());
  if (r.notices === 0) {
    console.log(`${school.nameBn}: কিছু যোগ হয়নি — নোটিশগুলো আগেই আছে।`);
    return;
  }
  console.log(`${school.nameBn}: ${r.notices}টি নোটিশ, ${r.published}টি প্রকাশিত (${r.onWebsite}টি ওয়েবসাইটে), ${r.withPdf}টিতে PDF।`);
  console.log("দেখতে: http://demo.localhost:3000/admin/notices — ওয়েবসাইটে: http://demo.localhost:3000");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
