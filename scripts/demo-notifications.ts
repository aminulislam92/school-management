// npm run demo:notifications -- --school demo
//
// Development only (T14.6): made-up notifications in a test school's bells — staff ones (leave,
// application, online fee, profile change, marks time, SMS credit, notice) and, for the first three
// active students with a login (or a guardian with one), absence, fee due, result, receipt,
// notice. Running it again adds nothing (src/server/demo/notifications-demo.ts). Refuses a
// database that isn't on this computer.
import { PrismaClient } from "@prisma/client";
import { fillNotificationsDemo } from "../src/server/demo/notifications-demo";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
  console.error(`Refused: only a database on this computer (DATABASE_URL host is "${host || "?"}"). This tool writes made-up notifications.`);
  process.exit(1);
}

const db = new PrismaClient();

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}" (the subdomain, e.g. demo)`);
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
