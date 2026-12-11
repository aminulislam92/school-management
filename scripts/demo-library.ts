// npm run demo:library -- --school demo
//
// Development only (T16.8): a made-up library for a test school — books and copies, the rules,
// cards for the first sections' students and the staff, six weeks of loans (some late, a fine or
// two), a lost card and a lost book (src/server/demo/library-demo.ts). Running it again adds
// nothing. Live server: only with --live, into a demo school (T22.1). Students come first (demo:csv).
import { PrismaClient } from "@prisma/client";
import { toDhakaYmd } from "../src/lib/dates";
import { fillLibraryDemo } from "../src/server/demo/library-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const db = new PrismaClient();

async function main() {
  const school = await demoSchool(db, code);
  const r = await fillLibraryDemo(school.id, toDhakaYmd(new Date()));
  console.log(`${school.nameBn}: ${r.books}টি বই (${r.copies}টি কপি), ${r.cards}টি কার্ড, ${r.loans}বার বই দেওয়া — ফেরত ${r.returned}টি (দেরিতে ${r.late}টি) যোগ হয়েছে।`);
  if (r.books === 0 && r.cards === 0 && r.loans === 0) console.log("  কিছু যোগ হয়নি: আগেই চালানো হয়েছে।");
  else if (r.cards === 0) console.log("  কার্ড দেওয়া যায়নি: এ বছর কোনো শিক্ষার্থী বা স্টাফ নেই (আগে demo:csv / demo:staff চালান)।");
  console.log("দেখতে: http://demo.localhost:3000/admin/library/desk — রিপোর্ট: /admin/library/reports — লেবেল: /admin/library/books/labels — পোর্টাল: /portal/library");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
