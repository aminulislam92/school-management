// npm run demo:staff -- --school demo            (seed 2026)
// npm run demo:staff -- --school demo --seed 7
//
// Development only (T11.6): fills the empty profiles (PDS) of a test school's teachers and staff
// with made-up details — parents, birth date, addresses, job, MPO/NTRCA, exams passed, trainings,
// bank name (never an account number) — and adds made-up teachers and staff if the school has
// fewer than 8 and 3, shown on the website. Profiles that already have something are left alone,
// so running it again changes nothing (src/server/demo/staff-demo.ts). Refuses a database that
// isn't on this computer.
import { PrismaClient } from "@prisma/client";
import { toDhakaYmd } from "../src/lib/dates";
import { fillStaffDemo } from "../src/server/demo/staff-demo";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";
const seed = Number(arg("seed") || 2026);

const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
  console.error(`Refused: only a database on this computer (DATABASE_URL host is "${host || "?"}"). This tool writes made-up staff profiles.`);
  process.exit(1);
}

const db = new PrismaClient();

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}" (the subdomain, e.g. demo)`);
  const r = await fillStaffDemo(db, school.id, { seed, today: toDhakaYmd(new Date()) });
  console.log(`${school.nameBn}: ${r.added} made-up people added, ${r.filled} profiles filled.`);
  console.log("ওয়েবসাইটে দেখতে: http://demo.localhost:3000/teachers — কার ছবি/ফোন দেখাবে, সেটা সেটিংস → ওয়েবসাইট → শিক্ষক-কর্মচারী পাতায়।");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
