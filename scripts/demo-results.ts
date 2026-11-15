// npm run demo:results -- --school demo            (seed 2026, files to demo-data/results/demo)
// npm run demo:results -- --school demo --seed 7 --out some/folder
//
// Development only: a test school's two demo exams (half-yearly, annual), its result rules
// (up to class eight the annual exam; from class nine half-yearly 30% + annual 70%) and marks for
// every student — two sections of the annual exam as Excel files to upload instead — plus a
// README with the students whose result is known in advance and a checklist
// (src/server/demo/results-fill.ts). The results themselves are made on the results page.
// Run again: the marks of these two exams are replaced. Refuses a database that isn't on this computer.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "../src/lib/db";
import { forSchool } from "../src/server/db/school-db";
import { fillResultsDemo, resultsReadme } from "../src/server/demo/results-fill";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";
const seed = Number(arg("seed") || 2026);
const out = path.resolve(arg("out") || path.join("demo-data", "results", code));

const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
  console.error(`Refused: only a database on this computer (DATABASE_URL host is "${host || "?"}"). This tool replaces marks.`);
  process.exit(1);
}

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}"`);
  const admin = await db.user.findFirst({ where: { schoolId: school.id, isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin user");
  const d = await fillResultsDemo(forSchool(school.id), school.id, { id: admin.id, roles: ["ADMIN"] }, { seed });
  if (!d.sessions.length) throw new Error("No current session with classes, sections and subjects — set them up first");

  if (!d.marks && !d.excel.length) throw new Error("No students in the classes yet — import the demo lists first (npm run demo:csv, then the students import page)");
  mkdirSync(path.join(out, "excel"), { recursive: true });
  for (const e of d.excel) writeFileSync(path.join(out, "excel", e.file), e.buffer);
  writeFileSync(path.join(out, "README.md"), resultsReadme(school.nameBn, d));

  console.log(`${school.nameBn}: ${d.sessions.length} session, ${d.marks} marks, ${d.excel.length} Excel files, ${d.known.length} students with a known result`);
  if (d.skipped.length) console.log(`No subjects set up (skipped): ${d.skipped.join(", ")}`);
  console.log(`→ ${out}`);
  console.log("README.md-তে কোন শিক্ষার্থীর কী রেজাল্ট আসার কথা আর কী কী দেখবেন, লেখা আছে।");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
