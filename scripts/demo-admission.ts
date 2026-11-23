// npm run demo:admission -- --school demo            (seed 2026)
// npm run demo:admission -- --school demo --seed 7
//
// Development only: an online admission to look at — a published circular, open now, for Class
// One (lottery, age 6–7), Six and Nine (admission test; Nine with the group and the subjects the
// school set), and Eleven if there is a current college session (SSC GPA merit); made-up children
// apply through the real rules, about half pay in cash at the office, a few are rejected
// (src/server/demo/admission-demo.ts). A school that already has the demo circular is left alone.
// Refuses a database that isn't on this computer.
import { db } from "../src/lib/db";
import { forSchool } from "../src/server/db/school-db";
import { fillAdmissionDemo } from "../src/server/demo/admission-demo";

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
  console.error(`Refused: only a database on this computer (DATABASE_URL host is "${host || "?"}"). This tool writes made-up applications.`);
  process.exit(1);
}

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}" (the subdomain, e.g. demo)`);
  const admin = await db.user.findFirst({ where: { schoolId: school.id, isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("This school has no active admin to act as.");
  const r = await fillAdmissionDemo(forSchool(school.id), school.id, admin.id, { seed });
  if (r.skipped) {
    console.log(`${school.nameBn}: the demo circular is already there — nothing added.`);
    return;
  }
  if (r.closed) {
    console.log(`${school.nameBn}: this school can't take applications now (the admission module isn't in its plan, it is view-only, or it is suspended).`);
    return;
  }
  for (const c of r.circulars) console.log(`  ${c.title} → http://demo.localhost:3000/admin/admission/${c.id}`);
  console.log(`${school.nameBn}: ${r.applied} applications (${r.paid} paid in cash, ${r.rejected} rejected, the rest waiting).`);
  if (r.failed.length) console.log(`Not made (${r.failed.length}), first: ${r.failed.slice(0, 3).join(" | ")}`);
  console.log("ওয়েবসাইটে: http://demo.localhost:3000/admission");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
