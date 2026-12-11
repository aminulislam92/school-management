// npm run demo:popups -- --school demo
//
// Development only (T20.3): made-up pop-up messages for a test school — "admission open" with a
// picture (shows on the home page), a health warning for every page, a sports day that starts in 10
// days (src/server/demo/popups-demo.ts). Running it again adds nothing. On the live server: only with --live, into a demo school (scripts/demo-target.ts). The picture goes to the storage in .env.
import { PrismaClient } from "@prisma/client";
import { fillPopupsDemo } from "../src/server/demo/popups-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const db = new PrismaClient();

async function main() {
  const school = await demoSchool(db, code);
  const r = await fillPopupsDemo(school.id);
  console.log(`${school.nameBn}: ${r.popups}টি পপআপ (${r.pictures}টি ছবিসহ) যোগ হয়েছে।`);
  if (r.popups === 0) console.log("  কিছু যোগ হয়নি: আগেই চালানো হয়েছে (বা ১০টি পপআপ আছে)।");
  console.log("দেখতে: নতুন ট্যাবে http://demo.localhost:3000 — অ্যাডমিন: /admin/settings/website/popups");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
