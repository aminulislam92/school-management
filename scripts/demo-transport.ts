// npm run demo:transport -- --school demo
//
// Development only (T17.5): made-up school transport for a test school — three vehicles (papers
// ending and ended among them), three routes with stops, times and fees, the first studying
// students on them, a message to a route (src/server/demo/transport-demo.ts). Running it again adds
// nothing. Live server: only with --live, into a demo school (T22.1). Students come first (demo:csv).
import { PrismaClient } from "@prisma/client";
import { toDhakaYmd } from "../src/lib/dates";
import { fillTransportDemo } from "../src/server/demo/transport-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const db = new PrismaClient();

async function main() {
  const school = await demoSchool(db, code);
  const r = await fillTransportDemo(school.id, toDhakaYmd(new Date()));
  console.log(`${school.nameBn}: ${r.vehicles}টি গাড়ি, ${r.routes}টি রুট, ${r.riders} জন শিক্ষার্থী রুটে, ${r.notices}টি বার্তা যোগ হয়েছে।`);
  if (r.vehicles + r.routes + r.riders === 0) console.log("  কিছু যোগ হয়নি: আগেই চালানো হয়েছে।");
  else if (r.riders === 0) console.log("  রুটে শিক্ষার্থী যোগ হয়নি: এ বছর কোনো শিক্ষার্থী নেই (আগে demo:csv চালান)।");
  console.log("দেখতে: http://demo.localhost:3000/admin/transport — ফি: /admin/fees/transport — পোর্টাল: /portal/transport");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
